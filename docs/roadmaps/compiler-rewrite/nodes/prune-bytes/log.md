# Log: prune-bytes

- Baseline: `gate --set base --set tuning --set heldout --set heldout2` on `5edecb3`, saved as `gate-base.txt`. Soundness 0 differences both targets, gzip total 59526 against 77972 (0.763), worst file `heldout/tree_view` 1.105.
- Estimate per unit: 48 bytes per cache node, 32 per input, 24 per output, 24 per child cache, summed over the tree. Compared with the unit source length times `MAX_CACHE_RATIO`.
- Measured the estimate over source length for every unit on the dev sets (after the existing prune): largest 3.2, then 3.08, 2.84, 2.83.
- Tried 2: gzip total 59526 to 59215, work per file unchanged on the dev sets. But 10 existing tests that pin the cached form of small units failed, and it dropped blocks in units that are not large. Not what the node is for.
- Tried 3.5: one test failed (`groups.test.ts`, `shares one compare between sibling elements`, a 3-component unit).
- Chose 4: no dev-set unit and no existing test reaches it, so the gate output is identical to the baseline (`gate-branch.txt`, `diff` empty). The guard only acts on larger units than the dev sets hold. A 20-paragraph unit written without spaces reaches 4.2 and is the unit test.
- Candidates: value blocks that `findUselessBlocks` accepts with no minimum input count, so no component element, no call and no component-bound host element. Dropped largest first, skipped when a kept block lists the output. Branch caches left empty go through the existing `pruneNode`.
