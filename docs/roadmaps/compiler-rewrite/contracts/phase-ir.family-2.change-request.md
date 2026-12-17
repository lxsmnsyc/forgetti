# Change request: phase-ir, parameter default blocks

- From node: family-2
- Status: proposed (adapted locally, no type change)

## Problem

Rule D keeps a parameter's default literal (`x = {}`, `{ x = [] }`) across renders. Its value is computed in the parameter list, which is outside every statement of the body, so the `SlotBlock.at` rule ("the block's code is inserted before the statement that holds `at`") has no statement to use.

## Proposed change

No type changes. Add to the `SlotBlock.at` comment:

```ts
  // Root nodes: a value block whose one output is the default value of a plain name in the
  // unit's parameter list (the right side of an `AssignmentPattern`) is a default block. Emit
  // replaces the default with `void 0` and runs the block right after the cache header, as
  // `if (x === void 0) { <block> x = <slot>; }`. Its `at` is the output range.
```

And in "Behavior": "A default block has no inputs. Every other block reads the parameter name after it was filled in."

## Affected nodes

- `emit`: `findDefaultName` and `createDefaultCode` in `src/next/emit/index.ts` (built in family-2).
- Planner passes: `plan/defaults.ts` and `GroupPlanner.planDefault` (built in family-2). No other pass reads or moves such a block; `branches` and `loops` match blocks by `at` and by call ranges inside the body, which a parameter range never equals.
