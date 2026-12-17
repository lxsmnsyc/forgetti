# Outcome: gate-3

## Built

- `benchmarks/compare/src/gate.ts`: the clean set is `heldout3` (`CLEAN_SET`, exported), and `runGate(results, sets, cleanSet?)` takes another. Committed first and alone (`1ae3d1d`), before any `heldout3` row of next was read.
- `benchmarks/compare/src/compilers.ts`: `countRcFunctions` counts React Compiler's compiled share per function. Events are grouped by `fnLoc.start`; a function is compiled on any `CompileSuccess`, else it is one bailout. Same commit.
- `benchmarks/compare/src/cli.ts`: `gate --clean <set>`. Same commit.
- `benchmarks/compare/test/gate.test.ts`: tests for the per-function count and the clean-set option; the existing tests use `heldout3` as the clean set.
- `benchmarks/compare/results/gate-3.md`: the report.
- `benchmarks/compare/results/gate-3/`:
  - `heldout3/`, `all-sets/`: `checks.txt` and `table.txt`.
  - `per-file.md`: every file, from `all-sets/checks.txt` by `regate/per-file.ts`.
  - `dev-before/`, `dev-after/`: dev-set gate (clean set `heldout2`) before and after the share change.
  - `next-5308757/heldout3.txt`, `heldout2-check.txt`: next at `5308757` against next now.
  - `mutate.txt`: the mutation report on the batch head.
  - `save.ts`: `regate/save.ts` with `--clean` and `--compiler`.
  - `next-base.ts`: runs next from an older checkout as a cell of the current harness.

## Proof

Not a fix node.

## Result

- result: **work miss** (sound and within size; ships in place of forgetti 0.8 per debate-2 Q1). No kill criterion fired.
- Seal: `shasum -a 256 -c` on the 61 hashes in `corpus-heldout-3/outcome.md`: 61 OK, and the folder holds those 61 files only.
- Thresholds:

| Threshold | `heldout3` alone | All sets (5 sets, 70 files) |
| --- | --- | --- |
| 0 differences, React and Preact | 0 and 0, pass | 0 and 0, pass |
| React total work below React Compiler | 577 against 519, **miss** | 1083 against 1242, pass |
| React, no file above React Compiler | 4 above, **miss** (`clock` 117/91, `product_page` 17/12, `rate` 88/73, `year_view` 186/174) | 6 above, **miss** (those 4, `heldout2/toaster_store` 49/45, `tuning/callback_globals` 8/3) |
| Preact total work below uncompiled | 577 against 650, pass | 1061 against 1778, pass |
| Preact, no file above uncompiled | 0 above, pass | 0 above, pass |
| Total gzip at most 1.0 times React Compiler | 0.795 (31116 / 39161), pass | 0.774 (90642 / 117133), pass |
| No file above 1.15 times React Compiler gzip | worst `switch` 0.950, pass | worst `heldout/tree_view` 1.105, pass |
| Compiled share on held-out files | 54/59 (0.915) against 53/59 (0.898), pass | 151/160 (0.944) against 144/160 (0.900), pass |

- React Compiler wrong steps replaced: only `tuning/callback_globals` (6 steps, total +2), as in `regate`. None on `heldout3`.
- next at `5308757` against next now on `heldout3`: 577 against 577 on React and on Preact, equal on every file; gzip 31099 against 31116. The planner changes after `regate` saved no step on `heldout3`. On `heldout2` the same script gives 259 against 132 (React) and 256 against 129 (Preact), equal to `regate` for the old commit.
- forgetti 0.8 (reported only): `heldout3` total 69 on both targets, wrong steps on `progress`, `rate`, `steps`, `year_view`; sound and below next on `clock`, `product_page`, `search_filter`, `switch`.
- Kill criteria: 0 differences; gzip 0.795 and 0.774, under 1.3; family nodes are judged on the development sets by their own nodes.
- Mutation check on the batch head (`pnpm --filter compare mutate`, dev sets only, next): exit 0. 5634 mutants, 5268 live, 365 inert, 0 broken, 1 hung (`heldout2/toaster_store` `alias-prop-call/call#14`, plain never ends, as before), 0 failing. Allowed: 120 memo, 16 props mutation, 1 hook result. Report in `results/gate-3/mutate.txt`.
- reproduce: commit `exp/gate-3` head (gate code from `1ae3d1d` on `7aa40e4`), `pnpm install`, `pnpm build`, then `pnpm --filter compare gate --set heldout3` and `pnpm --filter compare gate --set base,tuning,heldout,heldout2,heldout3` (both exit 1). Baseline: `git worktree add .claude/worktrees/gate3-base 5308757`, `pnpm -C .claude/worktrees/gate3-base install`, then `pnpm --filter compare exec node results/gate-3/next-base.ts ../../.claude/worktrees/gate3-base <out> heldout3`. Node 26.12.1, macOS, 8 cores, 8 GB RAM.

Follow-ups, one line each (not built):

- `heldout3/clock`: next does the uncompiled work on every step; React Compiler skips the 3 child renders on equal-input steps (`same`, `same_value`, `bigger`, `format_hour`, `numbers/rerender`, `numbers/hide_numbers`), 117 against 91.
- `heldout3/rate`: equal-props steps (`same`, `same_props`, `set_value/rerender`) give 5 child renders where React Compiler renders 0, 88 against 73.
- `heldout3/year_view`: `same` gives 12 child renders where React Compiler renders 0, 186 against 174.
- `heldout3/product_page`: `same_product`, `no_description`, `sold_out` render 1 to 2 more children than React Compiler, 17 against 12.
- forgetti 0.8 is sound and lower on `heldout3/clock` (16), `product_page` (7), `search_filter` (14), `switch` (6).

## Deviations

- `src/compilers.ts`, `src/cli.ts` and `test/gate.test.ts` are outside the owned paths. The per-function share needs the logger events, which only `compilers.ts` sees; the task allowed it.
- The harness at `5308757` has no `heldout3` folder and no sibling-module support (`table --set heldout3` fails: unknown set). As the task allowed, next's source at `5308757` was loaded from a worktree at that commit through the current harness (`results/gate-3/next-base.ts`). The runtime is the current `runtime/next.ts`, which did not change since `5308757`. Checked against `regate` on `heldout2`: equal.
- Outputs are written by `results/gate-3/save.ts`, which calls the same `collect` and `runGate` as `cli.ts`, as in `regate`.
- One empty `python3` heredoc was run by mistake early on (no effect, nothing written).

## Stubs left

- None.

## Gotchas

- `save.ts` and `next-base.ts` must run with `benchmarks/compare` as the working directory, and their output paths are relative to it.
- `next-base.ts` writes the old cells under the set name `<set>-next-5308757` in `.out/`, so Vite does not return the current cell's cached module.
- React Compiler under Babel 7 compiles 5 of 5 functions in `heldout3/clock` and lowers its work to 91; the `corpus-heldout-3` numbers (117, 1/26) were under Babel 8.

## Proposed learnings

- Run the previous gate's commit on a new held-out set at every gate | next now equals next@5308757 on all of `heldout3` while it halved on `heldout2`, so gains on exposed sets did not carry over | docs/roadmaps | no
- Count a black-box compiler's bailouts per function, not per logged event | React Compiler logs several errors for one function | benchmarks/compare | yes (`test/gate.test.ts`)

## Verification

- `pnpm --filter compare test`: 45 passed, 6 skipped (held-out tests need `--set`).
- `pnpm --filter compare typecheck`: pass.
- `pnpm format:check`: pass.
- `pnpm --filter compare mutate`: exit 0, 0 failing (see Result).
- `git worktree remove .claude/worktrees/gate3-base`: done.

## Size

- Estimated M, actual M.

## Orchestrator notes (from the fresh review)

- Every `heldout3` number reproduced from a clean `.out`; the seal holds; the gate change (`1ae3d1d`) was committed before any `heldout3` row of next was produced; next@5308757 really ran the old source (same process gives 259 and 132 on `heldout2`).
- Preact per-file rule: `debate-2/debate.md` says "total and every file strictly below uncompiled output". The gate checks "no file above" (the `amendment-1` wording). On `heldout3`, `clock`, `progress`, `rate` and `year_view` equal uncompiled on Preact, so under the strict reading the Preact per-file threshold is also missed. Either reading gives the same result: a sound, within-size work miss (Q1).
- Not reproduced by the reviewer: the all-sets gate and the mutation run.
