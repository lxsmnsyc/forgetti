# vite-plugin-forgetti

> Vite plugin for [`forgetti`](https://github.com/lxsmnsyc/forgetti)

[![NPM](https://img.shields.io/npm/v/vite-plugin-forgetti.svg)](https://www.npmjs.com/package/vite-plugin-forgetti)

`vite-plugin-forgetti` compiles your components and hooks with `forgetti` during the Vite build and the dev server. It supports Vite 5, 6, 7 and 8, and needs Node.js 20 or later.

## Install

```bash
npm install forgetti
npm install -D vite-plugin-forgetti
```

```bash
yarn add forgetti
yarn add -D vite-plugin-forgetti
```

```bash
pnpm add forgetti
pnpm add -D vite-plugin-forgetti
```

## Usage

React 19, with `@vitejs/plugin-react`:

```js
import react from '@vitejs/plugin-react';
import forgetti from 'vite-plugin-forgetti';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    forgetti({
      preset: 'react',
      filter: {
        include: 'src/**/*.{ts,js,tsx,jsx}',
        exclude: 'node_modules/**/*.{ts,js,tsx,jsx}',
      },
    }),
  ],
});
```

Preact 11, with `@preact/preset-vite`:

```js
import preact from '@preact/preset-vite';
import forgetti from 'vite-plugin-forgetti';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact(), forgetti({ preset: 'preact' })],
});
```

The plugin runs before the React, Preact and Astro JSX plugins, wherever you put it in `plugins`.

## Options

| Option           | Default                                       | What it does                              |
| ---------------- | --------------------------------------------- | ----------------------------------------- |
| `preset`         | `'react'` when no options are passed          | `'react'`, `'preact'` or your own preset. |
| `filter.include` | `'src/**/*.{jsx,tsx,ts,js,mjs,cjs}'`          | Modules to compile.                       |
| `filter.exclude` | `'node_modules/**/*.{jsx,tsx,ts,js,mjs,cjs}'` | Modules to leave alone.                   |

The plugin removes the query from a module id before it filters it, so `/src/App.tsx?v=1` is compiled. A module with no component or hook to cache is returned unchanged.

The 0.8 `babel` option is removed. The plugin calls the `forgetti` compiler and no longer depends on `@babel/core`.

The plugin does not print the compiler's diagnostics. To see why a component was left as written, call `compile()` from `forgetti` on the file and read `diagnostics`.

## Docs

- [How forgetti compiles a component](https://github.com/lxsmnsyc/forgetti/tree/main/docs/optimizations.md)
- [Configuration reference](https://github.com/lxsmnsyc/forgetti/tree/main/docs/configuration.md)

## Sponsors

![Sponsors](https://github.com/lxsmnsyc/sponsors/blob/main/sponsors.svg?raw=true)

## License

MIT © [lxsmnsyc](https://github.com/lxsmnsyc)
