---
title: Configuration reference
type: reference
---

# Configuration reference

This page lists the public API of `forgetti` 0.9 and the options of its Vite and Rollup plugins, in the order of the package entry. For what the compiler does with your code, read [How forgetti compiles a component](./optimizations.md).

The `forgetti` package exports `compile`, `PRESETS` and the types `CompileOptions`, `CompileResult`, `Preset`, `ImportDefinition`, `RawRegExp`, `HookType`, `BailoutReason` and `Diagnostic`. It has no default export.

## Plugin options

`vite-plugin-forgetti` and `rollup-plugin-forgetti` take the same options.

```ts
interface ForgettiPluginOptions {
  preset: 'react' | 'preact' | Preset;
  filter?: {
    include?: FilterPattern;
    exclude?: FilterPattern;
  };
}
```

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `preset` | `'react'`, `'preact'` or a [`Preset`](#preset) | `'react'` when no options are passed | The preset passed to `compile()`. |
| `filter.include` | `FilterPattern` from `@rollup/pluginutils` | `'src/**/*.{jsx,tsx,ts,js,mjs,cjs}'` | Modules to compile. |
| `filter.exclude` | `FilterPattern` | `'node_modules/**/*.{jsx,tsx,ts,js,mjs,cjs}'` | Modules to leave alone. |

Notes:

- The plugins remove the query from a module id before they filter it, so `/src/App.tsx?v=1` is compiled.
- The plugins call `compile()` with the module id as `filename` and `sourceMap: true`. A module with no unit to cache is returned unchanged.
- The plugins do not report diagnostics. Call [`compile()`](#compile) to read them.
- The 0.8 `babel` option is removed.

```js
import forgetti from 'vite-plugin-forgetti';

export default {
  plugins: [
    forgetti({
      preset: 'react',
      filter: {
        include: 'src/**/*.{ts,js,tsx,jsx}',
        exclude: 'node_modules/**/*.{ts,js,tsx,jsx}',
      },
    }),
  ],
};
```

## `compile`

```ts
declare function compile(code: string, options: CompileOptions): CompileResult;
```

Compiles one module and returns the new code, a source map and the diagnostics.

Parameters:

| Name | Type | Required | What it does |
| --- | --- | --- | --- |
| `code` | `string` | yes | The module source. JS, JSX, TS and TSX are accepted. |
| `options` | [`CompileOptions`](#compileoptions) | yes | The preset, the file name and the source map switch. |

Returns a [`CompileResult`](#compileresult).

Throws an `Error` when the module has a syntax error. The message is the parser's first error followed by `(at <offset>)`, where the offset is a UTF-16 index into `code`. Valid code never throws.

```js
import { compile } from 'forgetti';

const result = compile('export function Title({ text }) { return <h1>{text}</h1>; }', {
  preset: 'react',
  filename: 'title.jsx',
});

console.log(result.code);
console.log(result.diagnostics);
```

Notes:

- `compile()` is a pure function of its inputs.
- A unit that bails out is left as written and gets one [`Diagnostic`](#diagnostic).
- Code outside components and hooks is not changed, except for the imports forgetti adds.

## `CompileOptions`

```ts
interface CompileOptions {
  preset: 'react' | 'preact' | Preset;
  filename: string;
  sourceMap?: boolean;
}
```

| Field | Type | Default | What it does |
| --- | --- | --- | --- |
| `preset` | `'react'`, `'preact'` or [`Preset`](#preset) | required | The built-in preset to use, or your own. |
| `filename` | `string` | required | The module's file name. Its extension picks the parser language, so use `.jsx` or `.tsx` for JSX. It is also the source map's source. |
| `sourceMap` | `boolean` | `false` | Return a source map in `map`. |

## `CompileResult`

```ts
interface CompileResult {
  code: string;
  map: SourceMap | null;
  diagnostics: Diagnostic[];
  units: { name: string; compiled: boolean }[];
}
```

| Field | What it holds |
| --- | --- |
| `code` | The compiled module. The input itself when no unit has anything to cache. |
| `map` | A `magic-string` source map. `null` when `sourceMap` is off, or when the module came back unchanged. |
| `diagnostics` | One entry per unit that bailed out. Empty when every unit compiled. |
| `units` | Every component and hook found, with `compiled: false` for units that bailed out or were skipped. |

## `Diagnostic`

```ts
interface Diagnostic {
  unit: string;
  reason: BailoutReason;
  start: number;
  end: number;
  message: string;
}
```

A unit that forgetti left as written, and why.

| Field | What it holds |
| --- | --- |
| `unit` | The component or hook name. |
| `reason` | A [`BailoutReason`](#bailoutreason). |
| `start`, `end` | The code that caused the bailout, as UTF-16 indices into the input. Not byte offsets. |
| `message` | A sentence that names the value, such as ``component Cart mutates props through `items` ``. |

A unit marked `/* @forgetti skip */` gets no diagnostic. [How forgetti compiles a component](./optimizations.md#2-eligibility) shows a diagnostic for a full example.

## `BailoutReason`

| Reason | The unit |
| --- | --- |
| `mutates-props` | Changes a prop, or an object reached from props. |
| `mutates-state` | Changes a state value from `useState` or `useReducer`. |
| `mutates-hook-argument` | Is a hook that changes one of its arguments. |
| `stores-fresh-in-ref` | Stores a value created in this render in `ref.current`. |
| `stores-fresh-in-module` | Stores a value created in this render in a module variable. |
| `returns-fresh-from-hook` | Is a hook that returns a value created in this render that a closure changes later. |
| `escaping-closure` | Passes out a closure that holds a value that can still change. |
| `conditional-hook` | Calls a hook in a branch, in a loop or after an early return. |
| `unsupported-syntax` | Uses a form the compiler cannot check, such as a local that holds `globalThis`, `window` or `self`. |

## `PRESETS`

```ts
declare const PRESETS: Record<'react' | 'preact', Preset>;
```

The built-in presets. Pass `'react'` or `'preact'` as `preset`, or start your own preset from a copy of one.

| | `react` | `preact` |
| --- | --- | --- |
| Component filter | `^[A-Z]` | `^[A-Z]` |
| Hook filter | `^use[A-Z0-9]` | `^use[A-Z0-9]` |
| `useRef` for the cache | `react` | `preact/hooks` |
| Hooks | `useRef`, `useMemo`, `useCallback`, `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `useState`, `useReducer`, `use`, `useEffectEvent` from `react` | `useRef`, `useMemo`, `useCallback`, `useEffect`, `useLayoutEffect`, `useState`, `useReducer` from `preact/hooks`. The same hooks plus `useInsertionEffect`, `use` and `useEffectEvent` from `preact/compat` |
| HOCs | `forwardRef`, `memo` from `react` | `forwardRef`, `memo` from `preact/compat` |

The `react` preset targets React 19. The `preact` preset targets Preact 11.

## `Preset`

```ts
interface Preset {
  filters: { component: RawRegExp; hook?: RawRegExp };
  runtime: { useRef: ImportDefinition };
  imports: {
    hooks: (ImportDefinition & { type: HookType })[];
    hocs: ImportDefinition[];
  };
}
```

| Field | What it does |
| --- | --- |
| `filters.component` | Names that mark a function as a component. Tested on the function name, or on the variable name for a function held in a `const`. |
| `filters.hook` | Names that mark a function as a hook. A function that matches is compiled as a hook. |
| `runtime.useRef` | Where the output imports `useRef` from, for `useCache`. |
| `imports.hooks` | Hooks forgetti knows, each with a [`HookType`](#hooktype). |
| `imports.hocs` | Higher-order components whose first argument is a component, such as `memo` and `forwardRef`. |

A preset is plain data, so a plugin can take it from JSON-like config. This preset compiles components for a library that re-exports React's hooks from `my-react`:

```js
import { compile } from 'forgetti';

const myReact = {
  filters: {
    component: { source: '^[A-Z]', flags: '' },
    hook: { source: '^use[A-Z0-9]', flags: '' },
  },
  runtime: {
    useRef: { kind: 'named', name: 'useRef', source: 'my-react' },
  },
  imports: {
    hooks: [
      { kind: 'named', name: 'useRef', source: 'my-react', type: 'ref' },
      { kind: 'named', name: 'useMemo', source: 'my-react', type: 'memo' },
      { kind: 'named', name: 'useState', source: 'my-react', type: 'state' },
      { kind: 'named', name: 'useEffect', source: 'my-react', type: 'effect' },
    ],
    hocs: [{ kind: 'named', name: 'memo', source: 'my-react' }],
  },
};

const result = compile('export function App() { return <main />; }', {
  preset: myReact,
  filename: 'app.jsx',
});
```

## `HookType`

What forgetti may assume about a known hook.

| Type | Hooks in the built-in presets | What forgetti assumes |
| --- | --- | --- |
| `ref` | `useRef` | The result is a stable object. |
| `memo` | `useMemo` | The callback runs only when the deps change. The result is opaque. |
| `callback` | `useCallback` | The result is opaque. |
| `effect` | `useEffect`, `useLayoutEffect`, `useInsertionEffect` | The callback never runs during render. |
| `state` | `useState`, `useReducer` | The result is `[value, setter]`. The value is never mutated, and the setter is stable. |
| `use` | `use` | It may be called in branches and loops. It is never cached. |
| `effect-event` | `useEffectEvent` | The result is never an input of a slot. |

## `ImportDefinition`

```ts
type ImportDefinition =
  | { kind: 'named'; name: string; source: string }
  | { kind: 'default'; source: string };
```

A named or default import. `{ kind: 'named', name: 'useRef', source: 'react' }` means `import { useRef } from 'react'`.

## `RawRegExp`

```ts
interface RawRegExp {
  source: string;
  flags: string;
}
```

A `RegExp` as plain data. `{ source: '^[A-Z]', flags: '' }` is `/^[A-Z]/`.

## `forgetti/runtime`

The compiled output imports `useCache`, `branch`, `keep` and `EMPTY` from `forgetti/runtime`. You do not call them yourself. [How forgetti compiles a component](./optimizations.md#5-emit) says what each one does.

## Related

- [How forgetti compiles a component](./optimizations.md)
- [Vite plugin](../packages/vite/README.md)
- [Rollup plugin](../packages/rollup/README.md)
