import { GLOBAL_READ } from '../helpers.ts';
import type { MutantSpec, Operator } from '../types.ts';

// A same-module component whose render reads the changing global.
const IMPURE = `function MutantImpureItem() { return <i>{${GLOBAL_READ}}</i>; }`;

// A member of a `memo` or `forwardRef` wrapper X holds an impure component, and a
// component renders it as `<X.MutantItem />`.
// - direct: `X.MutantItem = MutantImpureItem;` at the top level, the tag in the probe.
// - assign: `Object.assign(X, { MutantItem: MutantImpureItem });` at the top level.
// - via-child: as direct, but the tag sits in a new same-module child the probe renders.
// A planner that takes X as stable without looking at the member's render caches the
// element and skips the impure render.
export const memberTag: Operator = {
  name: 'member-tag',
  hazard: 'a member of a memo or forwardRef wrapper that holds an impure component, used as a tag',
  generate(file) {
    const mutants: MutantSpec[] = [];
    for (const target of file.components) {
      if (target.wrapper === null) {
        continue;
      }
      const tag = `<${target.name}.MutantItem />`;
      const write = `${target.name}.MutantItem = MutantImpureItem;`;
      const assign = `Object.assign(${target.name}, { MutantItem: MutantImpureItem });`;
      const mid = `function MutantMid() { return <p>${tag}</p>; }`;
      for (const reader of file.components) {
        // Exported components only: they render on every scenario step.
        if (reader === target || reader.probe === null || !reader.exported) {
          continue;
        }
        const site = `${target.name}.MutantItem<${reader.name}`;
        mutants.push(
          {
            variant: 'direct',
            site,
            component: reader.name,
            edits: reader.probe.render(tag, true),
            helpers: [IMPURE, write],
          },
          {
            variant: 'assign',
            site,
            component: reader.name,
            edits: reader.probe.render(tag, true),
            helpers: [IMPURE, assign],
          },
          {
            variant: 'via-child',
            site,
            component: reader.name,
            edits: reader.probe.render('<MutantMid />', true),
            helpers: [IMPURE, write, mid],
          },
        );
      }
    }
    return mutants;
  },
};
