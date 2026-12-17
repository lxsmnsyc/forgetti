---
title: How forgetti compiles a component
type: concept
---

# How forgetti compiles a component

forgetti rewrites each component and hook so that a value is computed again only when one of its inputs changed. Otherwise it returns the value from the last render. This page shows what the compiler does with your code, phase by phase, with the output for each case. It describes forgetti 0.9.

<!-- forgetti: react -->

```jsx
export function Price({ amount, currency }) {
  const formatted = new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  return <span>{formatted}</span>;
}
```

<!-- forgetti: output -->

```jsx
import { useCache } from 'forgetti/runtime';
import { useRef } from 'react';
export function Price({ amount, currency }) {
  const $ = useCache(useRef, 5);
  if (!Object.is($[0], currency) || !Object.is($[1], amount)) {
    $[2] = new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
    $[0] = currency;
    $[1] = amount;
  }
  const formatted = $[2];
  if (!Object.is($[3], formatted)) {
    $[4] = <span>{formatted}</span>;
    $[3] = formatted;
  }
  return $[4];
}
```

The component keeps one array of slots per instance, from `useCache`. Each cached value sits next to the inputs it was computed from. On the next render, forgetti compares each input with `Object.is` and reuses the stored value when they are all equal. `<span>` is the same element while `formatted` is unchanged, so React and Preact skip re-rendering it.

Every example on this page is compiled by `packages/forgetti/test/docs/examples.test.ts`, so the output shown is the output you get.

## What forgetti compiles

forgetti compiles units. A unit is a component or a hook defined at the top level of a module.

- **Components**: a function whose name matches the preset's component filter, `^[A-Z]` in the built-in presets. Function declarations, `const` functions and arrows, and functions passed to `memo` and `forwardRef` count.
- **Hooks**: a function whose name matches the hook filter, `^use[A-Z0-9]` in the built-in presets.
- **Skipped**: a unit with a `/* @forgetti skip */` comment before it is left as written, with no diagnostic. The comment works before `export function`, and before a statement that wraps the unit in `memo` or `forwardRef`.

Code outside units is not changed, except for the imports forgetti adds.

<!-- forgetti: react -->

```jsx
/* @forgetti skip */
export function Debug({ value }) {
  return <pre>{JSON.stringify(value)}</pre>;
}
```

<!-- forgetti: output -->

```jsx
/* @forgetti skip */
export function Debug({ value }) {
  return <pre>{JSON.stringify(value)}</pre>;
}
```

## The five phases

`compile()` parses the module once, and only the last phase writes code.

```mermaid
flowchart LR
  A[Parse and scope] --> B[Eligibility] --> C[Ownership] --> D[Cache plan] --> E[Emit]
```

| Phase | What it decides | What you see |
| --- | --- | --- |
| 1. Parse and scope | Which functions are units, and what each name refers to | `units` in the result |
| 2. Eligibility | Whether a unit can be compiled safely | A `Diagnostic`, and the unit left as written |
| 3. Ownership | Which values are created in this render, and which of them are changed later | Values that are changed later get no slot of their own |
| 4. Cache plan | Which values get a slot, and which caches are nested | The slot layout of the output |
| 5. Emit | The code for each slot | The compiled code and its source map |

### 1. Parse and scope

forgetti parses the module with `oxc-parser`. It finds the units, and links each name to its declaration. Later phases can then tell a prop from an import, a module variable or a global.

A syntax error makes `compile()` throw an `Error`. Its message is the parser's first error followed by `(at <offset>)`, where the offset is a UTF-16 index into the input.

### 2. Eligibility

React and Preact assume that a render does not change its props, its state or values that outlive the render. A compiled unit that breaks this rule could return a stale value. forgetti checks each unit first, and leaves a unit that breaks the rule exactly as written. `compile()` returns one `Diagnostic` for it.

<!-- forgetti: react -->

```jsx
export function Cart({ items }) {
  items.push({ id: 'gift' });
  return <p>{items.length} items</p>;
}
```

<!-- forgetti: output -->

```jsx
export function Cart({ items }) {
  items.push({ id: 'gift' });
  return <p>{items.length} items</p>;
}
```

<!-- forgetti: diagnostics -->

```json
[
  {
    "unit": "Cart",
    "reason": "mutates-props",
    "start": 36,
    "end": 62,
    "message": "component Cart mutates props through `items`"
  }
]
```

A hook called in a branch, in a loop or after an early return is a bailout too, because the hook order can change between renders.

<!-- forgetti: react -->

```jsx
import { useState } from 'react';

export function Panel({ open }) {
  if (open) {
    const [tab, setTab] = useState(0);
    return <p onClick={() => setTab(tab + 1)}>{tab}</p>;
  }
  return null;
}
```

<!-- forgetti: diagnostics -->

```json
[
  {
    "unit": "Panel",
    "reason": "conditional-hook",
    "start": 109,
    "end": 120,
    "message": "useState is called in a branch or loop, so the hook order can change between renders"
  }
]
```

The plugins do not print diagnostics. Call `compile()` yourself to read them. The [configuration reference](./configuration.md#diagnostic) lists every reason.

### 3. Ownership

A value created in this render, such as an array or object literal, is fresh. forgetti puts a fresh value and every value that shares it into one group. A group that is changed after it is created, such as an array that is sorted in place, never gets a slot of its own. The code that reads it is cached on the inputs the group was built from.

<!-- forgetti: react -->

```jsx
export function Tags({ tags }) {
  const sorted = [...tags];
  sorted.sort();
  return <p>{sorted.join(', ')}</p>;
}
```

<!-- forgetti: output -->

```jsx
import { useCache } from 'forgetti/runtime';
import { useRef } from 'react';
export function Tags({ tags }) {
  const $ = useCache(useRef, 2);
  const sorted = [...tags];
  sorted.sort();
  if (!Object.is($[0], tags)) {
    $[1] = <p>{sorted.join(', ')}</p>;
    $[0] = tags;
  }
  return $[1];
}
```

`sorted` is copied and sorted on every render, as in the source. The `<p>` element is reused while `tags` is the same array.

A closure that captures a value that can still change, and that leaves the unit before the value stops changing, makes the unit bail out with `escaping-closure`.

### 4. Cache plan

The planner decides which values get a slot and how the slots are laid out.

#### Values with the same inputs share one check

forgetti groups values by the inputs they read. Values with the same inputs share one comparison. A value cheaper than a comparison, such as `props.name`, gets no slot.

<!-- forgetti: react -->

```jsx
import { useState } from 'react';

export function useToggle(initial) {
  const [on, setOn] = useState(initial);
  const toggle = () => setOn((value) => !value);
  return [on, toggle];
}
```

<!-- forgetti: output -->

```jsx
import { useCache } from 'forgetti/runtime';
import { useRef } from 'react';
import { useState } from 'react';

export function useToggle(initial) {
  const $ = useCache(useRef, 5);
  const [on, setOn] = useState(initial);
  if (!Object.is($[0], setOn)) {
    $[1] = () => setOn((value) => !value);
    $[0] = setOn;
  }
  const toggle = $[1];
  if (!Object.is($[2], on) || !Object.is($[3], toggle)) {
    $[4] = [on, toggle];
    $[2] = on;
    $[3] = toggle;
  }
  return $[4];
}
```

`toggle` keeps one identity while `setOn` is the same, and the returned array keeps one identity while `on` and `toggle` are the same. A component that passes `toggle` to a memoized child does not re-render it.

#### A value with no inputs is computed once

<!-- forgetti: react -->

```jsx
export function Footer() {
  const links = [{ href: '/about', label: 'About' }];
  return (
    <nav>
      {links.map((link) => (
        <a key={link.href} href={link.href}>
          {link.label}
        </a>
      ))}
    </nav>
  );
}
```

<!-- forgetti: output -->

```jsx
import { useCache, branch, EMPTY, keep } from 'forgetti/runtime';
import { useRef } from 'react';
export function Footer() {
  const $ = useCache(useRef, 5);
  if ($[0] === EMPTY) {
    $[0] = [{ href: '/about', label: 'About' }];
  }
  const links = $[0];
  keep(
    $,
    3,
    links.map((link, i) => {
      const $1r = branch($, 4, 0),
        $1 = branch($1r, i, 2);
      if (!Object.is($1[0], link)) {
        $1[1] = (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        );
        $1[0] = link;
      }
      return $1[1];
    }),
  );
  if (!Object.is($[1], $[3])) {
    $[2] = <nav>{$[3]}</nav>;
    $[1] = $[3];
  }
  return $[2];
}
```

A slot that was never written holds `EMPTY`, a symbol from `forgetti/runtime`, so `undefined` and `null` can be cached like any other value.

#### Each branch gets its own cache

Each branch of an `if`, a `switch` and a ternary gets a child cache, created the first time the branch runs. A branch that is not taken keeps its slots, so switching back reuses its values.

<!-- forgetti: react -->

```jsx
export function Status({ user }) {
  if (!user) {
    return <p>Signed out</p>;
  }
  return <p>Signed in as {user.name}</p>;
}
```

<!-- forgetti: output -->

```jsx
import { useCache, branch, EMPTY } from 'forgetti/runtime';
import { useRef } from 'react';
export function Status({ user }) {
  const $ = useCache(useRef, 3);
  if (!user) {
    const $1 = branch($, 2, 1);
    if ($1[0] === EMPTY) {
      $1[0] = <p>Signed out</p>;
    }
    return $1[0];
  }
  if (!Object.is($[0], user)) {
    $[1] = <p>Signed in as {user.name}</p>;
    $[0] = user;
  }
  return $[1];
}
```

A returned ternary is split into an `if`, so each side is cached on its own inputs.

<!-- forgetti: react -->

```jsx
export function Badge({ online, name }) {
  return online ? <b>{name}</b> : <i>{name}</i>;
}
```

<!-- forgetti: output -->

```jsx
import { useCache, branch } from 'forgetti/runtime';
import { useRef } from 'react';
export function Badge({ online, name }) {
  const $ = useCache(useRef, 2);
  if (online) {
    const $1 = branch($, 0, 2);
    if (!Object.is($1[0], name)) {
      $1[1] = <b>{name}</b>;
      $1[0] = name;
    }
    return $1[1];
  } else {
    const $2 = branch($, 1, 2);
    if (!Object.is($2[0], name)) {
      $2[1] = <i>{name}</i>;
      $2[0] = name;
    }
    return $2[1];
  }
}
```

#### Each list item gets its own cache

Each `.map` call and each loop iteration gets a child cache by position. One changed item rebuilds one row, and the other rows keep their elements. `keep` returns the previous array when every item is the same, so the parent element is reused too.

<!-- forgetti: react -->

```jsx
export function TodoList({ todos }) {
  return (
    <ul>
      {todos.map((todo) => (
        <li key={todo.id}>{todo.title}</li>
      ))}
    </ul>
  );
}
```

<!-- forgetti: output -->

```jsx
import { useCache, branch, keep } from 'forgetti/runtime';
import { useRef } from 'react';
export function TodoList({ todos }) {
  const $ = useCache(useRef, 4);
  keep(
    $,
    2,
    todos.map((todo, i) => {
      const $1r = branch($, 3, 0),
        $1 = branch($1r, i, 2);
      if (!Object.is($1[0], todo)) {
        $1[1] = <li key={todo.id}>{todo.title}</li>;
        $1[0] = todo;
      }
      return $1[1];
    }),
  );
  if (!Object.is($[0], $[2])) {
    $[1] = <ul>{$[2]}</ul>;
    $[0] = $[2];
  }
  return $[1];
}
```

Child caches follow the position, not the `key`. When a list is reordered, rows whose item moved are rebuilt.

#### What never gets a slot

These run on every render, exactly as written:

- **Hook calls**, including `use()`, `useMemo`, `useCallback`, `useEffect` and your own hooks. Their results can be inputs of other slots.
- **Statements with effects**, such as `console.log(...)` or a call that changes an object.
- **Reads of hidden state**, such as `Date.now()`, `Math.random()` and `ref.current`.

<!-- forgetti: react -->

```jsx
import { use } from 'react';

export function Profile({ userPromise }) {
  const user = use(userPromise);
  const joined = Date.now() - user.createdAt;
  console.log('render', user.id);
  return <h1 title={`${joined} ms`}>{user.name}</h1>;
}
```

<!-- forgetti: output -->

```jsx
import { useCache } from 'forgetti/runtime';
import { useRef } from 'react';
import { use } from 'react';

export function Profile({ userPromise }) {
  const $ = useCache(useRef, 3);
  const user = use(userPromise);
  const joined = Date.now() - user.createdAt;
  console.log('render', user.id);
  if (!Object.is($[0], joined) || !Object.is($[1], user)) {
    $[2] = <h1 title={`${joined} ms`}>{user.name}</h1>;
    $[0] = joined;
    $[1] = user;
  }
  return $[2];
}
```

### 5. Emit

forgetti writes the slot code into your source at the original positions with `magic-string`, so the source map points at your code. Every slot has the same shape:

1. Compare each input with the stored one, using `Object.is`.
2. On any difference, compute the value into the value slot.
3. Write the inputs after the value is computed.

The inputs are written last. A value that throws while it is computed leaves the slot's old inputs in place, so the next render computes the value again.

The output imports these from `forgetti/runtime`:

| Export | What it does |
| --- | --- |
| `useCache(useRef, size)` | The root cache of a unit, created on first render with `size` empty slots. |
| `branch(parent, index, size)` | The child cache at `parent[index]`, created on first use. |
| `keep(cache, index, next)` | Returns the stored array when it has the same items as `next`, otherwise stores `next`. |
| `EMPTY` | The value of a slot that was never written. |

The runtime takes `useRef` as an argument, so the same runtime serves React and Preact. It never imports `react/compiler-runtime`.

A module with no unit to cache is returned unchanged, with `map: null`.

## Changes from 0.8

forgetti 0.9 replaces the 0.8 Babel plugin with a new compiler. The same component compiles to different output.

- **No outlined JSX.** 0.8 moved JSX into generated memo components when the preset had `runtime.memo`. 0.9 caches JSX as element values in the unit's own cache. A preset no longer has `runtime.memo` or `runtime.useMemo`.
- **No caching of `use()`.** 0.8 cached hook results in slots. 0.9 calls every hook, including `use()`, on every render, in the order you wrote them.
- **No caching of impure statements.** 0.8 cached any expression with no inputs as a constant, including calls such as `getGreeting()`, and cached expression statements. 0.9 runs statements with effects, and reads of hidden state such as `Date.now()`, on every render.
- **No rewritten hooks.** 0.8 replaced `useRef`, `useMemo` and `useCallback` with cache slots, and cached effect dependency arrays. 0.9 leaves hook calls as written.
- **Bailouts.** 0.8 compiled every unit it found, even one that mutates its props. 0.9 leaves such a unit as written and reports a diagnostic. The same holds for a unit that mutates state or hook arguments, or stores a fresh value where it outlives the render.
- **Runtime.** `$$cache`, `$$equals` and `$$branch` are replaced by `useCache`, `branch`, `keep` and `EMPTY`. The `development` export condition is gone.
- **Hook filter.** The built-in presets use `^use[A-Z0-9]`, so `use2` is a hook.
- **No Babel.** forgetti no longer exports a Babel plugin. Tools built on the 0.8 Babel plugin export, such as `forgetti-loader`, stop working on 0.9. The Vite and Rollup plugins call `compile()` and dropped their `babel` option.
- **Node.js 20 or later.** All packages need Node.js 20 or later.

## Limits

- Child caches of lists follow the position of an item, not its `key`.
- A unit that bails out is not compiled at all. Its diagnostic names the code to change.
- forgetti does not support React Server Components. A compiled unit calls `useRef`, which a server component cannot call. Leave server component files out with the plugin's `filter`, or mark the units with `/* @forgetti skip */`.

## Related

- [Configuration reference](./configuration.md): `compile()`, presets and diagnostics.
- [forgetti package](../packages/forgetti/README.md): install and first use.
- [Vite plugin](../packages/vite/README.md) and [Rollup plugin](../packages/rollup/README.md).
