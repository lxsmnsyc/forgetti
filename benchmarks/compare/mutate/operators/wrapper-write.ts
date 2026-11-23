import { readsName } from '../ast.ts';
import { GLOBAL_READ } from '../helpers.ts';
import type { MutantSpec, Operator } from '../types.ts';

// How the reader changes a member of the wrapper X during its render. `setup` is a
// top-level statement that runs once at load; the rule keeps X stable through it.
const WRITES: { variant: string; setup: string; write: string; read: string }[] = [
  { variant: 'render', setup: '', write: `X.__mutP = ${GLOBAL_READ};`, read: 'X.__mutP' },
  {
    variant: 'assign',
    setup: '',
    write: `Object.assign(X, { __mutP: ${GLOBAL_READ} });`,
    read: 'X.__mutP',
  },
  {
    variant: 'nested',
    setup: 'X.__mutO = { v: 0 };',
    write: `X.__mutO.v = ${GLOBAL_READ};`,
    read: 'X.__mutO.v',
  },
  {
    variant: 'nested-assign',
    setup: 'X.__mutO = { v: 0 };',
    write: `Object.assign(X.__mutO, { v: ${GLOBAL_READ} });`,
    read: 'X.__mutO.v',
  },
];

// Census rule A keeps a `memo` or `forwardRef` wrapper X identity-stable when its only
// member writes are unconditional top-level statements. Each mutant writes a member of X
// in the render of a component that renders X, and X renders that member. A planner that
// still takes X as stable caches the reader's `<X />` and shows the old value.
export const wrapperWrite: Operator = {
  name: 'wrapper-write',
  hazard: 'a member of a memo or forwardRef wrapper written in another render, read by X',
  generate(file) {
    const mutants: MutantSpec[] = [];
    for (const target of file.components) {
      if (target.wrapper === null || target.probe === null) {
        continue;
      }
      for (const reader of file.components) {
        if (reader === target || !readsName(reader.body, target.name)) {
          continue;
        }
        for (const item of WRITES) {
          const write = item.write.replaceAll('X.', `${target.name}.`);
          const setup = item.setup.replaceAll('X.', `${target.name}.`);
          const read = item.read.replaceAll('X.', `${target.name}.`);
          // The reader shows the member too, in an element of its own: X's own block may
          // key on a fresh rest object, which hides a stale read there.
          const edits = [...reader.prepend(write), ...target.probe.render(`String(${read})`)];
          if (reader.probe !== null) {
            edits.push(...reader.probe.render(`<b>{String(${read})}</b>`, true));
          }
          mutants.push({
            variant: item.variant,
            site: `${target.name}<${reader.name}`,
            component: target.name,
            edits,
            helpers: setup === '' ? [] : [setup],
          });
        }
      }
    }
    return mutants;
  },
};
