# forgetti

> Solve your hook spaghetti (with more spaghetti). Inspired by React Forget.

[![NPM](https://img.shields.io/npm/v/forgetti.svg)](https://www.npmjs.com/package/forgetti)

forgetti is a compiler that adds memoization to React 19 and Preact 11 components and hooks. A compiled component computes a value again only when one of its inputs changed, so you do not write `useMemo`, `useCallback` or `memo` by hand.

## Install

Add forgetti and the plugin for your bundler. All packages need Node.js 20 or later.

```bash
npm install forgetti
npm install -D vite-plugin-forgetti
```

Then add the plugin to `vite.config.js`:

```js
import react from '@vitejs/plugin-react';
import forgetti from 'vite-plugin-forgetti';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), forgetti({ preset: 'react' })],
});
```

## Example

<!-- forgetti: react -->

```jsx
export function Price({ amount, currency }) {
  const formatted = new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
  return <span>{formatted}</span>;
}
```

compiles to:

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

The number is formatted again only when `amount` or `currency` changed, and `<span>` is the same element while `formatted` is unchanged.

## Why

> [!NOTE]
> The video explains the problems forgetti solves.

[![React without memo](https://img.youtube.com/vi/lGEMwh32soc/0.jpg)](https://www.youtube.com/watch?v=lGEMwh32soc 'React without memo')

## Packages

| Package                                     | What it is                                                    |
| ------------------------------------------- | ------------------------------------------------------------- |
| [`forgetti`](packages/forgetti)             | The compiler, `compile()`, and the runtime the output imports |
| [`vite-plugin-forgetti`](packages/vite)     | Vite plugin, for Vite 5 to 8                                  |
| [`rollup-plugin-forgetti`](packages/rollup) | Rollup plugin, for Rollup 3                                   |

Tools built on the 0.8 Babel plugin export, such as [`forgetti-loader`](https://github.com/SukkaW/forgetti-loader) for webpack and Next.js, stop working on 0.9.

## Demos

- [React](examples/react)
- [Preact](examples/preact)

## Docs

- [How forgetti compiles a component](docs/optimizations.md): the five compiler phases, with output for each case, and the changes from 0.8.
- [Configuration reference](docs/configuration.md): `compile()`, presets, diagnostics and plugin options.

## Sponsors

![Sponsors](https://github.com/lxsmnsyc/sponsors/blob/main/sponsors.svg?raw=true)

## License

MIT © [lxsmnsyc](https://github.com/lxsmnsyc)
