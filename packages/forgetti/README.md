# forgetti

> Solve your hook spaghetti (with more spaghetti). Inspired by React Forget.

[![NPM](https://img.shields.io/npm/v/forgetti.svg)](https://www.npmjs.com/package/forgetti)

forgetti is a compiler that adds memoization to React 19 and Preact 11 components and hooks. A compiled component computes a value again only when one of its inputs changed, so you do not write `useMemo`, `useCallback` or `memo` by hand.

## Install

```bash
npm install forgetti
```

```bash
yarn add forgetti
```

```bash
pnpm add forgetti
```

forgetti needs Node.js 20 or later. Most projects use it through a bundler plugin:

- [`vite-plugin-forgetti`](https://github.com/lxsmnsyc/forgetti/tree/main/packages/vite) for Vite 5 to 8.
- [`rollup-plugin-forgetti`](https://github.com/lxsmnsyc/forgetti/tree/main/packages/rollup) for Rollup 3.

## Example

This component:

<!-- forgetti: react -->

```jsx
import { useState } from 'react';

export function Greeting(props) {
  const [count, setCount] = useState(0);
  const message = `${props.greeting}, ${props.receiver}!`;
  return (
    <button type="button" title={message} onClick={() => setCount(count + 1)}>
      {message} ({count})
    </button>
  );
}
```

compiles to:

<!-- forgetti: output -->

```jsx
import { useCache } from 'forgetti/runtime';
import { useRef } from 'react';
import { useState } from 'react';

export function Greeting(props) {
  const $ = useCache(useRef, 4);
  const [count, setCount] = useState(0);
  const message = `${props.greeting}, ${props.receiver}!`;
  if (!Object.is($[0], message) || !Object.is($[1], setCount) || !Object.is($[2], count)) {
    $[3] = (
      <button type="button" title={message} onClick={() => setCount(count + 1)}>
        {message} ({count})
      </button>
    );
    $[0] = message;
    $[1] = setCount;
    $[2] = count;
  }
  return $[3];
}
```

The `<button>` element and its click handler are built again only when `message`, `setCount` or `count` changed.

## Use the compiler directly

```js
import { compile } from 'forgetti';

const result = compile('export function Title({ text }) { return <h1>{text}</h1>; }', {
  preset: 'react',
  filename: 'title.jsx',
  sourceMap: true,
});

console.log(result.code);
// A unit forgetti could not compile safely is left as written, with one diagnostic.
console.log(result.diagnostics);
```

`preset` is `'react'`, `'preact'` or your own preset. The bundler plugins do not print diagnostics, so call `compile()` to read them.

## Upgrading from 0.8

forgetti 0.9 replaces the 0.8 Babel plugin with a new compiler.

- The package no longer exports a Babel plugin. Tools built on it, such as `forgetti-loader` for webpack and Next.js, stop working on 0.9.
- The Vite and Rollup plugins dropped their `babel` option.
- The output no longer outlines JSX into memo components, and never caches `use()` or statements with effects.
- Node.js 20 or later is required.

[Changes from 0.8](https://github.com/lxsmnsyc/forgetti/tree/main/docs/optimizations.md#changes-from-08) lists every change.

## Docs

- [How forgetti compiles a component](https://github.com/lxsmnsyc/forgetti/tree/main/docs/optimizations.md): the five compiler phases, with output for each case.
- [Configuration reference](https://github.com/lxsmnsyc/forgetti/tree/main/docs/configuration.md): `compile()`, presets, diagnostics and plugin options.
- [Releases](https://github.com/lxsmnsyc/forgetti/releases)

## License

MIT © [lxsmnsyc](https://github.com/lxsmnsyc)
