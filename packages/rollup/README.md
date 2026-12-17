# rollup-plugin-forgetti

> Rollup plugin for [`forgetti`](https://github.com/lxsmnsyc/forgetti)

[![NPM](https://img.shields.io/npm/v/rollup-plugin-forgetti.svg)](https://www.npmjs.com/package/rollup-plugin-forgetti)

`rollup-plugin-forgetti` compiles your components and hooks with `forgetti` during the Rollup build. It supports Rollup 3, and needs Node.js 20 or later.

## Install

```bash
npm install forgetti
npm install -D rollup-plugin-forgetti
```

```bash
yarn add forgetti
yarn add -D rollup-plugin-forgetti
```

```bash
pnpm add forgetti
pnpm add -D rollup-plugin-forgetti
```

## Usage

```js
import forgetti from 'rollup-plugin-forgetti';

export default {
  input: 'src/index.jsx',
  plugins: [
    forgetti({
      preset: 'react',
      filter: {
        include: 'src/**/*.{ts,js,tsx,jsx}',
        exclude: 'node_modules/**/*.{ts,js,tsx,jsx}',
      },
    }),
    // ...then the plugin that transforms JSX and TypeScript
  ],
};
```

forgetti reads JSX and TypeScript and leaves them in its output. List it before the plugin that transforms JSX, so that plugin receives the compiled code.

## Options

| Option           | Default                                       | What it does                              |
| ---------------- | --------------------------------------------- | ----------------------------------------- |
| `preset`         | `'react'` when no options are passed          | `'react'`, `'preact'` or your own preset. |
| `filter.include` | `'src/**/*.{jsx,tsx,ts,js,mjs,cjs}'`          | Modules to compile.                       |
| `filter.exclude` | `'node_modules/**/*.{jsx,tsx,ts,js,mjs,cjs}'` | Modules to leave alone.                   |

The plugin removes the query from a module id before it filters it. A module with no component or hook to cache is returned unchanged.

The 0.8 `babel` option is removed. The plugin calls the `forgetti` compiler and no longer depends on `@babel/core`.

The plugin does not print the compiler's diagnostics. To see why a component was left as written, call `compile()` from `forgetti` on the file and read `diagnostics`.

## Docs

- [How forgetti compiles a component](https://github.com/lxsmnsyc/forgetti/tree/main/docs/optimizations.md)
- [Configuration reference](https://github.com/lxsmnsyc/forgetti/tree/main/docs/configuration.md)

## Sponsors

![Sponsors](https://github.com/lxsmnsyc/sponsors/blob/main/sponsors.svg?raw=true)

## License

MIT © [lxsmnsyc](https://github.com/lxsmnsyc)
