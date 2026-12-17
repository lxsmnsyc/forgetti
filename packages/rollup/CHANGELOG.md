# rollup-plugin-forgetti

## 0.9.0

### Minor Changes

- f91641d: - forgetti is a new compiler built on oxc-parser. It exports `compile(code, options)` and replaces the Babel plugin, which is removed.
  - `forgetti/runtime` exports `useCache`, `branch`, `keep` and `EMPTY` in place of the 0.8 helpers, and code compiled by 0.8 must be compiled again.
  - Tools built on the 0.8 Babel plugin export, such as `forgetti-loader`, stop working on 0.9.
  - The Vite and Rollup plugins call `compile()` and no longer depend on `@babel/core`. Their `babel` option is removed.
  - The plugins support React 19 and Preact 11.
  - All three packages need Node.js 20 or later, up from Node.js 10.
  - `vite-plugin-forgetti` supports Vite 5 to 8 and drops Vite 3 and 4.

### Patch Changes

- 964c250: Packages are built with tsdown. Files under `dist/` moved, so deep imports into `dist/` paths need updating. The `exports` entry points are unchanged.
- Updated dependencies [f91641d]
- Updated dependencies [964c250]
  - forgetti@0.9.0
