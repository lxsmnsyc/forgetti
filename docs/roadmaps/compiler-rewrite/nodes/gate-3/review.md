# Review: gate-3

Verdict: the work-miss result stands. Every number the worker claims for `heldout3` alone reproduces exactly. One wording gap needs an orchestrator note. It does not change the result.

Reviewed `exp/gate-3` (`1ae3d1d`, `00c4689`) in worktree `agent-a21d4d03c4ee4847e`. Expectations were written first, in `expectations.md`.

## Checks

1. **Order and scope of the gate change.**
   - `1ae3d1d` was committed at 11:18:52. The earliest `heldout3` folder in `.out/` was created at 11:18:58 (birth time of `next/react/heldout3`, `react-compiler/react/heldout3`). The `heldout3-next-5308757` output dates from 11:21. So the commit precedes every `heldout3` output.
   - The diff changes only `CLEAN_SET` (`heldout2` to `heldout3`, with a `--clean` option) and React Compiler share counting (`countRcFunctions` groups events by `fnLoc.start`). It changes no threshold.
   - `dev-before` against `dev-after` differs in 4 lines, all React Compiler share: `loop_shapes` 8/11 to 8/10, `hex_input` 2/4 to 2/3, `hue_slider` 2/5 to 2/4, held-out total 91/103 to 91/101. Work, gzip and differences are unchanged.
   - The branch changes no file under `packages/`.
2. **heldout3 gate from a clean `.out`.** I deleted all 9 `heldout3*` folders under `.out/` and ran `pnpm --filter compare gate --set heldout3`. The run exited 1 with:
   - React 577 against 519, 4 files above (`clock` 117/91, `product_page` 17/12, `rate` 88/73, `year_view` 186/174).
   - Preact 577 against 650.
   - gzip 0.795 (31116/39161), worst file `switch` 0.950.
   - Share 54/59 against 53/59.
   - 0 differences on both targets.
   - All values equal the worker's. The harness also never reads `.out` back. It only writes there (`run.ts:125`).
3. **next at `5308757`.** I extracted `packages/forgetti/src` at `5308757` with `git archive` and ran `results/gate-3/next-base.ts` against it.
   - `heldout2`: old 259 and new 132 (React), old 256 and new 129 (Preact), old gzip 20659. Old equals `regate`.
   - `heldout3`: old 577 and new 577 on both targets, equal on every file. Old gzip 31099, new 31116.
   - The old code really runs. In the same process, old and new give different work on `heldout2` and different gzip on 6 `heldout3` files. The old entry is a different absolute path, and its relative imports stay inside the old tree. Its only bare imports are `magic-string` and `oxc-parser`, and `packages/forgetti/package.json` and `runtime/` are unchanged since `5308757`. The old cells are written under `heldout3-next-5308757`, so compiled modules do not share a path with the current cells.
4. **Seal.** 3 SHA-256 values match `corpus-heldout-3/outcome.md`: `clock/input.jsx` `4337cb4a…`, `rate/scenarios.js` `cb5c08f9…`, `year_view/tile_group.jsx` `c63b08c9…`. `git log -- benchmarks/corpus/heldout3` shows only `1eaf5e3`. No corpus file is newer than the seal outcome.
5. **`clock`, next equals plain at 117.** next emits no cache slot in `Clock`. Its `Hand` elements (not `memo`, counted as `Child`) are built inside nested render functions (`renderHourHandFn` and the like), so all 3 `Hand` children re-render on every `Clock` render. React Compiler skips them on equal-input steps.

## Findings

- **Wording gap on Preact per file (minor, no change to the result).** `debate-2/debate.md` says "Preact: total and every file strictly below uncompiled output". The gate checks "no file above uncompiled" (`amendment-1.md` line 23), and debate-2 adopts "every amendment-1 rule". On `heldout3`, `clock`, `progress`, `rate` and `year_view` equal plain on Preact. Under the strict debate-2 wording those 4 files miss. That is a second work miss, sound and within size, so Q1 still gives the same result. `outcome.md` should note the reading it used.
- **Deviations accepted.** `src/compilers.ts`, `src/cli.ts` and `test/gate.test.ts` are outside the owned paths. The share fix needs the logger events, and the brief asked for it.
- **Not rerun by me.** The all-sets gate and the mutation check. The worker reports React 1083/1242, 6 files above, and mutate exit 0.

## Cleanup

- I removed the extracted old source (`packages/forgetti/.review-5308757`). The worktree is clean.
- My `heldout3` reruns are in the ignored `.out/`, along with `review-base-heldout2.txt` and `review-base-heldout3.txt`.
