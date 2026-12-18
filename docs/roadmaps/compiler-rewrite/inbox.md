# Inbox

Ideas parked for later. Each line says why it is not a node yet.

- Plugin diagnostics (2026-12-17): `vite-plugin-forgetti` and `rollup-plugin-forgetti` drop the `diagnostics` that `compile()` returns, so users get no hint why a component was left uncompiled. Option: `this.warn()` per diagnostic, maybe behind a plugin option. The maintainer said "maybe", so it waits for a decision.
- Rust React Compiler in the harness (2026-12-18): `benchmarks/compare` runs `babel-plugin-react-compiler` 1.0.0, the last Babel use in the repo. The Rust port (facebook/react #36173) ships as `oxc-transform-react` and `@swc/react-compiler`, both experimental. Switch when it is stable, after checking it gives the same output and work on the corpus.
- hook-result-cache partial (2026-12-18): branch `feat/hook-result-cache-partial` caches a hook value whose only other uses are members of the literal the hook returns. `base/hook` 6 to 2, sound on the gate and the mutation check, not reviewed. It assumes no consumer changes a returned member.
