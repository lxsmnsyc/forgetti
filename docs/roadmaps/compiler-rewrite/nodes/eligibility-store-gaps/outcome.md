# Outcome: eligibility-store-gaps

## Built

Per form of the brief:

- Store made by a callee (`fill(o, p); o.x.n = 1`): reproduced, closed. A call that gets a local and another watched argument makes the local a copy one level deep (`seedCallStore`). Writes to the local itself stay allowed, writes below it bail. Hook calls, fresh calls and member calls on unbound globals (`console.log`) are skipped.
- Alias before a store (`const a = o; a.x = p.box; o.x.n = 1`): reproduced, closed. `const a = o` joins both names into one alias set (`aliases`), and a store through one name applies to all (`applyStore`).
- Non-name store target (`getList().push(p.box); getList()[0].n = 1`): reproduced, closed. A store into a call result records what the callee may hold, keyed by the callee name (`calleeStores`). Later calls of that callee are judged by it. `(g[k] ||= []).push(p.box); g[k][0].n = 1` did not reproduce, it already bailed.
- Clone then mutate (`list.map((i) => ({ ...i }))`, `find`, write): reproduced, closed. `map` with a one-expression callback is now as deep as what the callback returns (`findMappedDerived`). `find`, `findLast`, `at`, `pop` and `shift` on a copy return an element of the copy. A callback that returns the element itself still bails.
- Global through an alias (`const g = globalThis; () => a + g.__g`): reproduced with `compile()`, closed by a bail. A local initialized to `globalThis`, `window` or `self` that is read makes the unit bail as `unsupported-syntax`. See Deviations.
- Imported helper that returns a captured prop: not reproduced. It needs hidden module state in the helper, and no input the compiler caches reaches it. No code change.

Files: `packages/forgetti/src/eligibility/index.ts`, `packages/forgetti/test/eligibility/store-gaps.test.ts` (12 tests, each bail with an allowed twin). `seed` now seeds element names (loop and callback parameters) before the declarators of each pass, so a `map` callback is judged by what its parameter holds.

## Proof

- base `c1406c8`, `pnpm --filter forgetti test test/eligibility/store-gaps`: 4 failed, 7 passed, as the first 11 tests were written. Failing: callee store, alias, call-result target, clone-then-mutate allowed. The global alias form was shown with `compile()` output: the closure is cached on `[a, g]` only.
- branch: same command, 12 of 12 pass. `pnpm --filter forgetti test`: 32 files, 633 tests pass.

## Deviations

- Global alias is closed by a bail in eligibility, not by treating the alias as a global in `plan/groups.ts`, which is outside the owned paths. The bail also covers aliases read during render, which the planner would cache the same way. Reason is `unsupported-syntax` because no `BailoutReason` fits. No change request written.

## Stubs left

- None.

## Gotchas

- A true fix for the global alias is in the planner: `ctx.globals` holds only unbound names. If the bail costs real files, move the rule to `plan/groups.ts` (`isGlobalStable`).
- `calleeStores` keys on callee text (`getList`, `store.getList`) and ignores arguments. `getList(a)` and `getList(b)` share an entry. This over-bails only.
- Stores through a call result are tracked per unit, not across components.
- Known false bailouts: a call that gets a local and a watched argument (`add(out, p.x)`) marks `out` as holding shared objects, so `out[0].n = 1` after it bails even if the helper keeps nothing.

## Proposed learnings

- None.

## Verification

- `pnpm --filter forgetti test`: 633 pass. `pnpm typecheck`: pass. `rtk proxy pnpm lint`: no errors, 9 warnings, none in changed files. `pnpm format:check`: pass.
- `pnpm --filter compare gate --set base --set tuning`: soundness 0 differences on React and Preact. Compiled share 72/73, the one bailout is `base/bailout` as before, so the eligibility result of the 15 base and 20 tuning files is unchanged. The one failing line, `tuning/callback_globals 8 > 3` (work above React Compiler), uses `globalThis` directly and no alias, so it does not come from this change. It is the known work miss of `gate-3`.

## Size

- Estimated S, actual M. Five forms, and the clone case needed a seed order change.
- Risk estimated low, measured low. Every change makes the checker bail more, except the `map` and `find` rule, which allows writes to a clone. That rule is limited to a one-expression callback and a receiver known to be a copy.
