# Log: eligibility-store-gaps

## Reproduction on `batch/compiler-rewrite` (c1406c8)

Command: `pnpm --filter forgetti test test/eligibility/store-gaps`. Build first: `pnpm install --frozen-lockfile`, `pnpm build`.
Test file: `packages/forgetti/test/eligibility/store-gaps.test.ts`. Result on base: 4 failed, 7 passed.

- Store by a callee (`fill(o, p); o.x.n = 1`): reproduced, wrongly allowed.
- Alias before a store (`const a = o; a.x = p.box; o.x.n = 1`): reproduced, wrongly allowed.
- Call-result store target (`getList().push(p.box); getList()[0].n = 1`): reproduced, wrongly allowed.
- `(g[k] ||= []).push(p.box); g[k][0].n = 1`: does not reproduce, already bails (`mutates-props`).
- Clone then mutate (`list.map((i) => ({ ...i }))`, then `find`, then a write): reproduced, false bailout.
- Global through an alias (`const g = globalThis; () => a + g.__g`): reproduced with `compile()`. The closure is cached on `a` and `g` only, so a change of `g.__g` is missed. The cause is in `plan/groups.ts` (`ctx.globals` holds only unbound names), outside the owned paths.
- Imported helper that returns a captured prop: not reproduced. It needs hidden module state, and no render input reaches it that the compiler could cache wrongly. No code change.
