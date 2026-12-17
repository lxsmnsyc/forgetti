# gate-3 expectations

Written by the reviewer before reading the `exp/gate-3` results.

## What a valid gate run must do

- **Order.** The `gate.ts` change (clean set to `heldout3`, share per function) is its own commit, and that commit precedes any heldout3 output of next.
- **Scope of the gate change.** The change touches only the clean set name and how React Compiler's compiled share is counted. On dev sets, only the RC share column may differ from the pre-change gate. Work, gzip and differences stay identical.
- **Thresholds.** Every rule from `debate-2/debate.md` is reported with its value, on heldout3 alone and on all 5 sets:
  - 0 differences on React and Preact.
  - React total strictly below RC, no file above RC.
  - Preact total and every file strictly below uncompiled.
  - Total gzip at most 1.0 times RC, no file above 1.15 times.
  - Compiled share at least RC's on held-out files.
- **RC baseline.** React Compiler runs under Babel 7, as in `results/rc-babel7/`.
- **Baseline compiler.** next at `5308757` is run on heldout3 from the old source, and reproduces `heldout2` React 259.
- **Mutation check.** Exits 0 on the batch head.
- **forgetti 0.8.** Reported only, not gated.
- **Outcome.** `outcome.md` says pass, work miss or kill, by the debate's rules.
- **No compiler change.** No change under `packages/` compiler source on the branch.

## How a gate can mislead

- **`gate.ts` changed after reading results.** A later commit, or an amend, that shifts thresholds or the clean set once heldout3 numbers are known.
- **Wrong clean set.** The gate still names `heldout2`, or "alone" rows include other sets.
- **Share counting.** RC share counted per error event, not per function, which lowers RC's share and flatters next. Or next counted per unit while RC is counted per function, in a way that differs.
- **Stale `.out` files.** Results read from cached output of an older compiler build. The fix is to delete the `.out` folders and rerun.
- **Baseline not the old commit.** The `5308757` runner imports modules by a path the harness already cached, so it runs current code. A match of 577 = 577 would then be a tautology.
- **Seal broken.** heldout3 file hashes differ from the sealed list, or heldout3 was read by planner work before the gate.
- **Unbuilt worktree.** The harness reads a `dist/` that does not match the branch source.
