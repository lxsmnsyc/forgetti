# Log: drop-babel

- Base grep `grep -rn "@babel" packages examples --include=package.json`:
  - `packages/forgetti/package.json:72: "@babel/core": "^7.23.7",`
  - `examples/preact/package.json:16: "@babel/core": "^7.23.7",`
- Acceptance does not hold, so the work is needed.
- Plan: `eslint-scope` (with `eslint-visitor-keys`) replaces Babel as the oracle in `scope.test.ts`. JSX references are resolved by the test with the scope manager. The Preact example drops `@preact/preset-vite`.
