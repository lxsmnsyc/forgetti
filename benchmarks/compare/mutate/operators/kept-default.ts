import { insert } from '../ast.ts';
import { ALIAS_HELPER, KEY_HELPER, readMark, writeMark } from '../helpers.ts';
import type { ComponentInfo, MutantSpec, Operator } from '../types.ts';

/** A global the module sets at load. The compiler cannot see what calling it does. */
const TOUCH_HELPER = `globalThis.__mutTouch = function (value) { ${writeMark('value')} };`;

/** A hook with a whole-parameter default that it changes, hands on or returns. */
function createHook(name: string, body: string): string {
  return `function ${name}(__mutValue = {}) { ${body} }`;
}

const HOOKS = {
  'hook-helper': createHook(
    'useMutantHelper',
    `__mutAlias(__mutValue); return ${readMark('__mutValue')};`,
  ),
  'hook-unknown': createHook(
    'useMutantUnknown',
    `globalThis.__mutTouch(__mutValue); return ${readMark('__mutValue')};`,
  ),
  'hook-return': createHook('useMutantReturn', 'return __mutValue;'),
  'hook-pattern': createHook(
    'useMutantPattern',
    '({ n: __mutValue.n } = { n: (__mutValue.n | 0) + 1 }); return __mutValue.n;',
  ),
  'hook-for-of': createHook(
    'useMutantForOf',
    'for (__mutValue.n of [(__mutValue.n | 0) + 1]) {} return __mutValue.n;',
  ),
};

/** A module object of primitives, which the escape check reads as shallow, and its reader. */
const SHALLOW_HELPER = 'const __mutShallow = { n: 0 };';
const SHALLOW_READER = 'function MutantShallowShow() { return <i>{__mutShallow.n}</i>; }';

/** The hazard variants on a new destructured prop `__mutOpt` with a fresh default. */
function createPropMutants(component: ComponentInfo): MutantSpec[] {
  const first = component.params[0];
  const probe = component.probe;
  if (first?.type !== 'ObjectPattern' || !probe) {
    return [];
  }
  const site = component.name;
  const added = insert(first.start + 1, ' __mutOpt = {}, ');
  const shown = probe.render(readMark('__mutOpt'));
  const mutants: MutantSpec[] = [
    {
      variant: 'helper',
      site,
      edits: [added, ...component.prepend('__mutAlias(__mutOpt);'), ...shown],
      helpers: [KEY_HELPER, ALIAS_HELPER],
    },
    {
      variant: 'unknown',
      site,
      edits: [added, ...component.prepend('globalThis.__mutTouch(__mutOpt);'), ...shown],
      helpers: [KEY_HELPER, TOUCH_HELPER],
    },
  ];
  // A ref callback runs after render, as a handler does, so plain always shows 0.
  if (probe.attributeAt !== null) {
    mutants.push({
      variant: 'handler',
      site,
      edits: [
        added,
        insert(probe.attributeAt, ` ref={() => { ${writeMark('__mutOpt')} }}`),
        ...shown,
      ],
      helpers: [KEY_HELPER],
    });
    // React sets `current` of an object ref at commit, so plain always shows false.
    mutants.push({
      variant: 'host-ref',
      site,
      edits: [
        added,
        insert(probe.attributeAt, ' ref={__mutOpt}'),
        ...probe.render('String(__mutOpt.current !== undefined)'),
      ],
    });
  }
  return mutants;
}

/** The hazard variants on a new hook whose default is used, because the component passes nothing. */
function createHookMutants(component: ComponentInfo): MutantSpec[] {
  const probe = component.probe;
  if (!probe) {
    return [];
  }
  const site = component.name;
  return [
    {
      variant: 'hook-helper',
      site,
      edits: [
        ...component.prepend('const __mutSeen = useMutantHelper();'),
        ...probe.render('__mutSeen'),
      ],
      helpers: [KEY_HELPER, ALIAS_HELPER, HOOKS['hook-helper']],
    },
    {
      variant: 'hook-unknown',
      site,
      edits: [
        ...component.prepend('const __mutSeen = useMutantUnknown();'),
        ...probe.render('__mutSeen'),
      ],
      helpers: [KEY_HELPER, TOUCH_HELPER, HOOKS['hook-unknown']],
    },
    {
      variant: 'hook-return',
      site,
      edits: [
        ...component.prepend(`const __mutSeen = useMutantReturn(); ${writeMark('__mutSeen')}`),
        ...probe.render(readMark('__mutSeen')),
      ],
      helpers: [KEY_HELPER, HOOKS['hook-return']],
      // The component changes the hook's result, which is out of contract.
      hookMutation: true,
    },
    {
      variant: 'hook-pattern',
      site,
      edits: [
        ...component.prepend('const __mutSeen = useMutantPattern();'),
        ...probe.render('__mutSeen'),
      ],
      helpers: [HOOKS['hook-pattern']],
    },
    {
      variant: 'hook-for-of',
      site,
      edits: [
        ...component.prepend('const __mutSeen = useMutantForOf();'),
        ...probe.render('__mutSeen'),
      ],
      helpers: [HOOKS['hook-for-of']],
    },
    {
      // A module object changed through a destructuring target in render, and read by a new
      // child that takes no props. Plain shows the current step. The step clock is used, not
      // a render count, so a render that `memo` skipped earlier cannot shift later values.
      variant: 'const-pattern',
      site,
      edits: [
        ...component.prepend('({ n: __mutShallow.n } = { n: globalThis.__mutG });'),
        ...probe.render('<MutantShallowShow />', true),
      ],
      helpers: [SHALLOW_HELPER, SHALLOW_READER],
    },
  ];
}

// Rule D keeps a fresh literal default while the argument is undefined. Each mutant changes
// such a default and renders the change count. Uncompiled, the default is new on every
// render, so the count stays at 1 (0 for `handler`, which writes after render). A compiler
// that keeps a default that something changes shows the count grow.
// - helper: a same-module function changes the default in render.
// - unknown: a call the compiler cannot see into (a global set at load) changes it.
// - handler: a ref callback on the probe's host element changes it after render.
// - hook-helper, hook-unknown: the same in a new hook with a whole-parameter default.
// - host-ref: the default is the `ref` of the probe's host element, so React sets `current`.
// - hook-pattern, hook-for-of: a new hook changes its default through a destructuring target
//   or a `for-of` head.
// - const-pattern: a module object of primitives changed through a destructuring target.
// - hook-return: the hook returns its default and the component changes it. That changes a
//   hook result, so it is flagged as hook result mutation (allowed). It no longer tests D.
export const keptDefault: Operator = {
  name: 'kept-default',
  hazard: 'a fresh default parameter changed by a helper, an unknown call or a handler',
  generate(file) {
    const mutants: MutantSpec[] = [];
    for (const component of file.components) {
      mutants.push(...createPropMutants(component), ...createHookMutants(component));
    }
    return mutants;
  },
};
