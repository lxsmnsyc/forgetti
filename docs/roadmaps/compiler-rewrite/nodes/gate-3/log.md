# Log: gate-3

- Branch `exp/gate-3`, reset to `batch/compiler-rewrite` (`7aa40e4`). `pnpm install`, `pnpm build`.
- Pre-change dev-set run (old gate, clean set `heldout2`) saved to `benchmarks/compare/.out/gate3-pre/` with `results/regate/save.ts`.
- React Compiler events, scratch script on dev files only: `tuning/loop_shapes` logs `CompileError` twice for the function at line 46. Under Babel 7, `heldout2/form_check` logs 6 successes and no errors (the 16 errors of the review were under Babel 8).
- Commit 1 changes:
  - `src/compilers.ts`: `countRcFunctions` groups React Compiler events by `fnLoc.start`. One unit per function: compiled on any `CompileSuccess`, else one bailout. An event without a location counts alone. Not an owned path (deviation, allowed by the task).
  - `src/gate.ts`: `CLEAN_SET` is `heldout3` and exported; `runGate` takes an optional `cleanSet`.
  - `src/cli.ts`: `--clean <set>` flag. Not owned (deviation).
  - `test/gate.test.ts`: per-function count test, clean-set option test, existing tests moved to `heldout3`.
  - `results/gate-3/save.ts`: copy of `regate/save.ts` with `--clean` and `--compiler`.
- Dev-set gate after commit 1, clean set `heldout2`: only React Compiler share fields changed (`loop_shapes` 8/11 to 8/10, `hex_input` 2/4 to 2/3, `hue_slider` 2/5 to 2/4; held-out share 91/103 to 91/101). Committed `1ae3d1d`.
- Gate on `heldout3` alone: exit 1. React 577 against 519, 4 files above. Everything else passes.
- Gate on all five sets: exit 1. React 1083 against 1242 (pass), 6 files above (miss). Everything else passes.
- Baseline: worktree at `5308757`, install and build. Its `table --set heldout3 --compiler next` fails (no `heldout3` folder; its harness has no siblings). Fallback `results/gate-3/next-base.ts`. Check on `heldout2`: 259 / 256 / gzip 20659, equal to `regate`. On `heldout3`: 577 / 577 on both targets, equal to next now on every file. Worktree removed.
- `pnpm --filter compare mutate`: exit 0, 0 failing, 1 hung (known).
- Seal check: `shasum -a 256 -c` on the 61 lines of `corpus-heldout-3/outcome.md`: 61 OK, and `find` lists 61 files. No file added or changed.
