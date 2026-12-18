---
id: drop-babel
title: Remove the last Babel dependencies
status: done
spent: 105618
priority: must
type: chore
milestone: release
size: S
added: 2026-12-17
verify: pnpm build && pnpm test
owns:
  - packages/forgetti/test/parse/scope.test.ts
  - packages/forgetti/package.json
  - examples/preact/**
  - pnpm-lock.yaml
depends_on:
  - on: switch
    kind: hard
    why: switch left @babel/core as a devDependency of forgetti and in the Preact example
---

# Remove the last Babel dependencies

## Goal

The maintainer asked for Babel to be gone from the repo, not only from the published dependencies (2026-12-17). After `switch`, two uses are left:

- `packages/forgetti/test/parse/scope.test.ts` uses Babel's scope analysis as the oracle for the compiler's reference resolution. `@babel/core` is a devDependency of `forgetti` for this test only.
- `examples/preact/package.json` lists `@babel/core`, because `@preact/preset-vite` needs it as a peer.

Replace the oracle with one that does not use Babel. Prefer an independent scope analyzer that reads the ESTree output of oxc-parser, such as `eslint-scope`, so the test still checks the compiler against a second implementation. Fixed expected tables are the fallback, and lose that check, so say so in the outcome if you take it. Keep every case the test has now.

For the Preact example, drop `@preact/preset-vite` and configure Vite for Preact directly (`esbuild` JSX options pointing at `preact`), unless that breaks the example. Record what the example loses, such as hot reload of components.

## Acceptance

- [x] `grep -rn "@babel" packages examples --include=package.json` finds nothing. `benchmarks/compare` keeps Babel to run React Compiler 1.0 as the yardstick (maintainer, 2026-12-18).
- [x] `scope.test.ts` keeps every case it has now and passes against the new oracle.
- [x] The Preact example builds and renders with `vite-plugin-forgetti`.
- [x] Full check passes.
