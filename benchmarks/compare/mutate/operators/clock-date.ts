import type { MutantSpec, Operator } from '../types.ts';

// `Date` uses that read the clock, each stored in a `const` of the component's render.
// `seen` shapes make a new date object on every uncompiled render; `shown` shapes make a
// value that changes with the step clock and render it.
const CLOCK_READS: { variant: string; value: string; shown: boolean }[] = [
  { variant: 'no-arg', value: 'new Date()', shown: false },
  { variant: 'spread', value: 'new Date(...[])', shown: false },
  { variant: 'call', value: 'new Date(Date())', shown: false },
  { variant: 'now-beside', value: 'new Date(0).getTime() + Date.now()', shown: true },
];

// A child that says whether it got another object than on its last render. It reads and
// writes a ref in render, so no planner caches its element.
const SEEN = `function MutantSeenDate({ d }) {
  const r = useRef(null);
  const isNew = r.current !== d;
  r.current = d;
  return <i>{isNew ? 'new' : 'same'}</i>;
}`;

// Census rule C takes `new Date(x)` with an argument as reading no clock. These shapes
// still read it: no argument, an empty spread, `Date()` as a call, and `Date.now()` beside
// `new Date(x)`. Uncompiled, each render makes a new date and the child says `new`. A
// planner that caches the `const` hands the child the same date, or the old time.
export const clockDate: Operator = {
  name: 'clock-date',
  hazard: 'new Date() with no argument, an empty spread, Date() or Date.now() beside new Date(x)',
  generate(file) {
    const mutants: MutantSpec[] = [];
    for (const component of file.components) {
      if (component.probe === null) {
        continue;
      }
      for (const read of CLOCK_READS) {
        const show = read.shown
          ? component.probe.render('String(__mutD)')
          : component.probe.render('<MutantSeenDate d={__mutD} />', true);
        mutants.push({
          variant: read.variant,
          site: component.name,
          edits: [...component.prepend(`const __mutD = ${read.value};`), ...show],
          helpers: read.shown ? [] : [SEEN],
          react: read.shown ? [] : ['useRef'],
        });
      }
    }
    return mutants;
  },
};
