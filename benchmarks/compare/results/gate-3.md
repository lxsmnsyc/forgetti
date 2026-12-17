# gate-3: hypothesis gate on heldout3 under debate 2

Verdict: **work miss**. Sound and within size, so the compiler ships in place of forgetti 0.8 with the miss recorded (`debate-2/debate.md`, Q1). No kill criterion fired.

- Missed thresholds:
  - React, total work strictly below React Compiler, on `heldout3` alone: next 577 against 519.
  - React, no file above React Compiler: 4 files above on `heldout3`, 6 on all sets.
- Every other threshold passes, on `heldout3` alone and on all sets.
- next on `heldout3` does exactly the work of next at `5308757` on every file (577 against 577, React and Preact). The debate-2 planner changes saved no step on `heldout3`.
- Commit measured: `batch/compiler-rewrite` at `7aa40e4` plus the gate commit `1ae3d1d` (clean set `heldout3`, React Compiler share per function). No compiler code changed.
- Corpus: 70 files. `base` 15, `tuning` 29, `heldout` 10, `heldout2` 8, `heldout3` 8.
- Seal: `shasum -a 256 -c` against the 61 hashes in `nodes/corpus-heldout-3/outcome.md`: 61 OK, and the folder holds exactly those 61 files.
- Targets: React 19.3.1 and Preact 11.2.0. React Compiler 1.0.0 runs under Babel 7, on React only.
- Commands, from `benchmarks/compare`:
  - `node results/gate-3/save.ts results/gate-3/heldout3 heldout3` (exit 1)
  - `node results/gate-3/save.ts results/gate-3/all-sets base tuning heldout heldout2 heldout3` (exit 1)
  - The same as `pnpm --filter compare gate --set heldout3` and `gate --set base,tuning,heldout,heldout2,heldout3`: `save.ts` calls the same `collect` and `runGate` as `src/cli.ts`.
- Outputs: `gate-3/heldout3/` and `gate-3/all-sets/` (`checks.txt`, `table.txt`), `gate-3/per-file.md` (from `all-sets/checks.txt` by `regate/per-file.ts`), `gate-3/next-5308757/` (baseline run), `gate-3/dev-before/` and `gate-3/dev-after/` (dev-set gate before and after the share change).
- Machine: 8 cores, 8 GB RAM, Node 26.12.1, macOS.

## Thresholds

Thresholds of `debate-2/debate.md` (the amendment-1 rules). Work is child re-renders plus `costly()` recomputes over the update steps (`sumWork` in `src/metrics.ts`). React Compiler's work is adjusted: on a step where its output differs from uncompiled output, the uncompiled count is used.

| Threshold                                                | `heldout3` alone                    | Result   | All sets                                | Result   |
| -------------------------------------------------------- | ----------------------------------- | -------- | --------------------------------------- | -------- |
| 0 differences, React                                     | 0                                   | pass     | 0                                       | pass     |
| 0 differences, Preact                                    | 0                                   | pass     | 0                                       | pass     |
| React total work strictly below React Compiler           | next 577, RC 519                    | **miss** | next 1083, RC 1242                      | pass     |
| React, no file above React Compiler                      | 4 files above                       | **miss** | 6 files above                           | **miss** |
| Preact total work strictly below uncompiled              | next 577, plain 650                 | pass     | next 1061, plain 1778                   | pass     |
| Preact, no file above uncompiled                         | 0 files above                       | pass     | 0 files above                           | pass     |
| Total gzip at most 1.0 times React Compiler              | 31116 against 39161, 0.795          | pass     | 90642 against 117133, 0.774             | pass     |
| No file above 1.15 times React Compiler gzip             | worst `switch` 0.950                | pass     | worst `heldout/tree_view` 1.105         | pass     |
| Compiled share at least React Compiler's, held-out files | 54/59 (0.915) against 53/59 (0.898) | pass     | 151/160 (0.944) against 144/160 (0.900) | pass     |

"All sets" is `base`, `tuning`, `heldout`, `heldout2` and `heldout3`. The compiled share on all sets counts the three `heldout*` sets. Counts and gzip are exact; the run is deterministic.

### Files above React Compiler (React)

| File                      | next | RC adjusted | plain | Steps where RC is lower                                                                                                                                                                                               |
| ------------------------- | ---- | ----------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heldout3/clock`          | 117  | 91          | 117   | `same`, `same_value`, `bigger`, `format_hour`, `numbers/rerender`, `numbers/hide_numbers` (r3 against r0), `no_second_hand` (r2 against r0), `long_marks` (r63 against r60), `numbers/show_numbers` (r15 against r12) |
| `heldout3/rate`           | 88   | 73          | 88    | `same`, `same_props`, `set_value/rerender` (r5 against r0)                                                                                                                                                            |
| `heldout3/year_view`      | 186  | 174         | 186   | `same` (r12 against r0)                                                                                                                                                                                               |
| `heldout3/product_page`   | 17   | 12          | 29    | `same_product`, `no_description` (r2 against r0), `sold_out` (r2 against r1)                                                                                                                                          |
| `heldout2/toaster_store`  | 49   | 45          | 74    | unchanged since `family-2`                                                                                                                                                                                            |
| `tuning/callback_globals` | 8    | 3 (raw 1)   | 8     | unchanged since `regate`                                                                                                                                                                                              |

On `heldout3`, next does exactly the uncompiled work on every step of `clock`, `progress`, `rate` and `year_view`. Every step where React Compiler is lower is a render where the parent's inputs are equal or a prop outside the children's inputs changed, and React Compiler skips the children. The compiled output of `heldout3` was not read, so no cause is named here (Q1: no fix round reads `heldout3` output).

### next at `5308757` against next now on `heldout3`

| File            | next@5308757 R | next R | next@5308757 P | next P | plain | gzip next@5308757 | gzip next |
| --------------- | -------------- | ------ | -------------- | ------ | ----- | ----------------- | --------- |
| `clock`         | 117            | 117    | 117            | 117    | 117   | 2711              | 2711      |
| `product_page`  | 17             | 17     | 17             | 17     | 29    | 6036              | 6057      |
| `progress`      | 24             | 24     | 24             | 24     | 24    | 4346              | 4389      |
| `rate`          | 88             | 88     | 88             | 88     | 88    | 3685              | 3685      |
| `search_filter` | 42             | 42     | 42             | 42     | 61    | 3181              | 3181      |
| `steps`         | 89             | 89     | 89             | 89     | 113   | 4299              | 4229      |
| `switch`        | 14             | 14     | 14             | 14     | 32    | 2201              | 2218      |
| `year_view`     | 186            | 186    | 186            | 186    | 186   | 4640              | 4646      |
| Total           | 577            | 577    | 577            | 577    | 650   | 31099             | 31116     |

Both are sound on every step (0 differences) and compile the same units (54/59). The planner work after `regate` (census, family-1, family-2, prune-bytes) changed no count on `heldout3` and added 17 bytes of gzip. On `heldout2`, which the census and family nodes measured, the same comparison is 259 against 132 on React and 256 against 129 on Preact (`next-5308757/heldout2-check.txt`).

How the baseline was run: the harness at `5308757` has no `heldout3` folder and cannot load sibling modules, so it cannot run 7 of the 8 cases. `results/gate-3/next-base.ts` loads `packages/forgetti/src/next/index.ts` from a worktree at `5308757` (`.claude/worktrees/gate3-base`, `pnpm install` and `pnpm build` there) through the current harness's loader, and runs it as a `next` cell next to the current `next` and `plain`. `runtime/next.ts` did not change between the two commits. Check: on `heldout2` the script gives next@5308757 259 React, 256 Preact, gzip 20659, equal to `regate.md`.

## React Compiler wrong steps replaced

Only `tuning/callback_globals`, as in `regate`. No step of `heldout3` was replaced: React Compiler is sound on every `heldout3` step.

| Step                       | RC count | Replaced by uncompiled |
| -------------------------- | -------- | ---------------------- |
| `GlobalMap/again`          | 0        | 0                      |
| `GlobalMap/clear_global`   | 0        | 0                      |
| `GlobalMemo/again`         | 0        | 1                      |
| `GlobalMemo/clear_global`  | 0        | 0                      |
| `GlobalPlain/again`        | 0        | 1                      |
| `GlobalPlain/clear_global` | 0        | 0                      |

## Compiled share, per function

React Compiler logs one event per error, so a function with three errors counted three bailouts. The gate now groups the events by function start (`countRcFunctions` in `src/compilers.ts`). On the dev sets only these React Compiler fields changed (`dev-before/checks.txt` against `dev-after/checks.txt`):

- `tuning/loop_shapes` 8/11 to 8/10, `heldout/hex_input` 2/4 to 2/3, `heldout/hue_slider` 2/5 to 2/4.
- Held-out share on `base tuning heldout heldout2`: 91/103 (0.883) to 91/101 (0.901). next 97/101 either way.

## forgetti 0.8 (reported, not a threshold)

- Totals, wrong steps included: React 428 (next 1083), Preact 406 (next 1061). On `heldout3` alone: 69 on both targets (next 577).
- Wrong steps on `heldout3`: `progress` (14 steps), `rate` (8), `steps` (1), `year_view` (26, mounts included), React and Preact. Full lists in `gate-3/all-sets/checks.txt`.
- Files where forgetti 0.8 is sound and does less work than next (follow-up candidates), `heldout3`:

| File                     | next R | forgetti 0.8 R | next P | forgetti 0.8 P |
| ------------------------ | ------ | -------------- | ------ | -------------- |
| `heldout3/clock`         | 117    | 16             | 117    | 16             |
| `heldout3/product_page`  | 17     | 7              | 17     | 7              |
| `heldout3/search_filter` | 42     | 14             | 42     | 14             |
| `heldout3/switch`        | 14     | 6              | 14     | 6              |

The other sets give the same list as `regate` and `family-2` (`base/hook`, `base/mutate`, `tuning/hook_nested`, `tuning/hook_object`, `tuning/stable_children`, `heldout/list_filters`, `heldout/table_sort`, `heldout/tree_view`, and all of `heldout2` except `accordion`).

## Per-file table

Columns: React work (next, React Compiler adjusted, plain, forgetti 0.8), Preact work (next, plain, forgetti 0.8), React gzip, compiled share on React. "wrong" marks forgetti 0.8 steps that differ from uncompiled output.

See `gate-3/per-file.md` for every file of every set. `heldout3` rows:

| file                   | next R | RC adj. R | plain R | f0.8 R       | next P | plain P | f0.8 P       | gzip next | gzip RC | ratio | compiled next | compiled RC | work rules   |
| ---------------------- | ------ | --------- | ------- | ------------ | ------ | ------- | ------------ | --------- | ------- | ----- | ------------- | ----------- | ------------ |
| heldout3/clock         | 117    | 91        | 117     | 16           | 117    | 117     | 16           | 2711      | 4745    | 0.571 | 5/5           | 5/5         | **above RC** |
| heldout3/product_page  | 17     | 12        | 29      | 7            | 17     | 29      | 7            | 6057      | 7038    | 0.861 | 16/16         | 14/16       | **above RC** |
| heldout3/progress      | 24     | 24        | 24      | 3 (14 wrong) | 24     | 24      | 3 (14 wrong) | 4389      | 4638    | 0.946 | 5/6           | 5/6         | pass         |
| heldout3/rate          | 88     | 73        | 88      | 13 (8 wrong) | 88     | 88      | 13 (8 wrong) | 3685      | 4828    | 0.763 | 3/5           | 4/5         | **above RC** |
| heldout3/search_filter | 42     | 42        | 61      | 14           | 42     | 61      | 14           | 3181      | 4362    | 0.729 | 10/11         | 11/11       | pass         |
| heldout3/steps         | 89     | 89        | 113     | 5 (1 wrong)  | 89     | 113     | 5 (1 wrong)  | 4229      | 5326    | 0.794 | 4/5           | 4/5         | pass         |
| heldout3/switch        | 14     | 14        | 32      | 6            | 14     | 32      | 6            | 2218      | 2334    | 0.950 | 4/4           | 3/4         | pass         |
| heldout3/year_view     | 186    | 174       | 186     | 5 (26 wrong) | 186    | 186     | 5 (26 wrong) | 4646      | 5890    | 0.789 | 7/7           | 7/7         | **above RC** |

## Kill criteria

None fired:

- Differences: 0 on both targets, every set.
- Total gzip: 0.795 on `heldout3`, 0.774 on all sets, under 1.3.
- Family nodes: judged on the development sets by `family-1` and `family-2`, not by this gate.

## Mutation check

`pnpm --filter compare mutate` on the batch head, development sets only (`heldout3` is not mutated): exit 0. 5634 mutants, 5268 live, 365 inert, 0 broken, 1 hung (`heldout2/toaster_store` `alias-prop-call/call#14`, whose plain run never ends), 0 failing. Allowed: 120 behind `memo`, 16 props mutation, 1 hook result mutation. Report: `gate-3/mutate.txt`.
