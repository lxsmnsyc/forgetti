import { insert, readsName } from '../ast.ts';
import { GLOBAL_READ } from '../helpers.ts';
import type { MutantSpec, Operator, SourceFile } from '../types.ts';

/**
 * Builds mutants that write `X.__mutP` without naming `X` as the written object, and
 * render `X.__mutP` in X and, in an element of its own, in the reader. `write(x)` is the
 * statement for X's name; `helpers` go with it.
 */
function createEscapeMutants(
  file: SourceFile,
  write: (name: string) => string,
  helpers: string[],
): MutantSpec[] {
  const mutants: MutantSpec[] = [];
  for (const target of file.components) {
    if (target.probe === null) {
      continue;
    }
    for (const reader of file.components) {
      if (reader === target || reader.probe === null || !readsName(reader.body, target.name)) {
        continue;
      }
      // A reader behind `memo` may skip a render, and the write with it, so components
      // outside the skipped body would show an older value for a legal reason.
      if (file.behindMemo.has(reader.name)) {
        continue;
      }
      const statement = write(target.name);
      const show = `String(${target.name}.__mutP)`;
      const probes = [
        ...target.probe.render(show),
        ...reader.probe.render(`<b>{${show}}</b>`, true),
      ];
      const site = `${target.name}<${reader.name}`;
      mutants.push({
        variant: 'render',
        site,
        component: target.name,
        edits: [...reader.prepend(statement), ...probes],
        helpers,
      });
      // In a ref callback, the write runs at commit, so the reader sees it from the
      // second render on.
      if (reader.probe.attributeAt !== null) {
        mutants.push({
          variant: 'handler',
          site,
          component: target.name,
          edits: [insert(reader.probe.attributeAt, ` ref={() => { ${statement} }}`), ...probes],
          helpers,
        });
      }
    }
  }
  return mutants;
}

// Writes a member of a component X through a local alias: `const a = X; a.__mutP = g;`.
// A planner that follows only X's own references misses the write and keeps X stable.
export const aliasWrite: Operator = {
  name: 'alias-write',
  hazard: 'a member of a component written through a local alias in render or a ref callback',
  generate(file) {
    return createEscapeMutants(
      file,
      (name) => `const __mutA = ${name}; __mutA.__mutP = ${GLOBAL_READ};`,
      [],
    );
  },
};

// Writes a member of a component X through a same-module helper: `__mutSet(X, g)`.
export const helperWrite: Operator = {
  name: 'helper-write',
  hazard: 'a member of a component written by a same-module helper it is passed to',
  generate(file) {
    return createEscapeMutants(file, (name) => `__mutSet(${name}, ${GLOBAL_READ});`, [
      'function __mutSet(c, v) { c.__mutP = v; }',
    ]);
  },
};
