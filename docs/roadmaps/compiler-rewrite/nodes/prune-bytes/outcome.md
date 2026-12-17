# Outcome: prune-bytes

## Built

- `packages/forgetti/src/next/plan/cost.ts`: `pruneBytes`, called by `runPrune` after the existing host-block rule. It estimates a unit's cache code (48 bytes per cache node, 32 per input, 24 per output, 24 per child cache) and compares it with the unit source length times `MAX_CACHE_RATIO` (4). Over the limit, it drops value blocks that hold no component element, no call and no component-bound host element, largest first, until under. A block that a kept block lists as an input stays. `findUselessBlocks` got a `minInputs` parameter (default `MIN_INPUTS`); the check passes 1.
- `packages/forgetti/test/next/emit/prune.test.ts`: 4 tests (small unit keeps blocks, large unit drops host blocks, component blocks kept, call blocks kept).

## Proof

- base: `5edecb3`, `gate --set base --set tuning --set heldout --set heldout2`: gzip total 59526 against 77972 (0.763), worst file `heldout/tree_view` 1.105, soundness 0 differences on React and Preact. Saved as `gate-base.txt`.
- branch: same command, output identical (`gate-branch.txt`, `diff` empty). Gzip total 0.763, worst 1.105, work per file unchanged.

## Deviations

- The threshold changes nothing on the dev sets. No threshold both shrank something and kept the existing tests: 2 shrank gzip total to 59215 with work unchanged, but failed 10 tests that pin small-unit output; 3.5 failed 1 test. The largest dev-set ratio is 3.2. The guard acts only on units larger or denser than the dev sets hold. See `log.md`.

## Stubs left

- None.

## Gotchas

- The byte estimate is rough and not read from emitted code. Cache code cannot exceed about 4.3 times a source made only of one-input paragraphs, so 4 is near the ceiling for real code. Raise the weights, not the ratio, if the guard should act sooner.
- `mutate` and `gate` print React act warnings on stderr. Redirect stderr when saving gate output.

## Proposed learnings

- A guard on unseen code needs its threshold set above every dev-set unit, or it re-tunes the dev sets | the dev sets are the only measurement | packages/forgetti/src/next/plan | no

## Verification

- `pnpm --filter forgetti test`: 28 files, 624 tests pass.
- `pnpm --filter compare test`: pass. `pnpm --filter compare mutate`: exit 0, 5634 mutants, 661 s, only the allowed difference classes (one hung mutant in `heldout2/toaster_store`, as in family-2).
- `rtk proxy pnpm lint`: 0 errors (existing warnings only). `pnpm format:check`, `pnpm typecheck`: pass.
- Dev-set gate: 0 differences both targets, output identical to the baseline.

## Size

- Estimated S, actual S.

## Orchestrator notes

- Reviewed by the orchestrator, not a fresh reviewer: the guard is dormant on every measured file (gate output identical), and dropping a cache block only recomputes its value, so soundness rests on `isRead` keeping blocks another block reads. Checked in the diff.
