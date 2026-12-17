import { GLOBAL_READ } from '../helpers.ts';
import type { MutantSpec, Operator } from '../types.ts';

// Each shape puts a literal into a prop of a new same-module child. The literal's contents
// change through a local that changes between renders, never through the global itself.
// `setup` runs at the start of the component's render. `show` is the child's body.
const SHAPES: { variant: string; setup: string; literal: string; tag: string; show: string }[] = [
  {
    variant: 'local',
    setup: `const __mutL = ${GLOBAL_READ};`,
    literal: '{ v: __mutL }',
    tag: 'MutantShowValue',
    show: 'String(o.v)',
  },
  {
    variant: 'let',
    setup: `let __mutL = 0; __mutL = ${GLOBAL_READ};`,
    literal: '{ v: __mutL }',
    tag: 'MutantShowValue',
    show: 'String(o.v)',
  },
  {
    variant: 'nested',
    setup: `const __mutL = ${GLOBAL_READ};`,
    literal: '{ v: [__mutL] }',
    tag: 'MutantShowValue',
    show: 'String(o.v)',
  },
  {
    variant: 'method',
    setup: `const __mutL = ${GLOBAL_READ};`,
    literal: '{ get() { return __mutL; } }',
    tag: 'MutantShowGet',
    show: 'String(o.get())',
  },
  {
    variant: 'closure',
    setup: `const __mutL = ${GLOBAL_READ};`,
    literal: '() => __mutL',
    tag: 'MutantShowCall',
    show: 'String(o())',
  },
  {
    variant: 'changed',
    setup: `const __mutA = { v: 0 }; __mutA.v = ${GLOBAL_READ};`,
    literal: '{ a: __mutA }',
    tag: 'MutantShowChanged',
    show: 'String(o.a.v)',
  },
];

// Census rule B gives a fresh literal in a component's prop its own block keyed on the
// literal's own inputs. A planner that misses an input (one read in a method or closure
// body, or a local object changed before the element) keeps the old literal, and the
// child renders the old value.
export const literalInput: Operator = {
  name: 'literal-input',
  hazard: 'a literal in a component prop whose contents change through a changing local',
  generate(file) {
    const mutants: MutantSpec[] = [];
    for (const component of file.components) {
      if (component.probe === null) {
        continue;
      }
      for (const shape of SHAPES) {
        mutants.push({
          variant: shape.variant,
          site: component.name,
          edits: [
            ...component.prepend(shape.setup),
            ...component.probe.render(`<${shape.tag} o={${shape.literal}} />`, true),
          ],
          helpers: [`function ${shape.tag}({ o }) { return <i>{${shape.show}}</i>; }`],
        });
      }
    }
    return mutants;
  },
};
