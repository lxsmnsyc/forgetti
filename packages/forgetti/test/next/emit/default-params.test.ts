import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compile } from '../../../src/next';
import type { Props, StepResult } from './harness';
import { RUNTIME, loadModule, prepareOutDir, removeOutDir, runSteps } from './harness';

beforeAll(prepareOutDir);
afterAll(removeOutDir);

// The mutation check's clock: a global the test moves before every step.
function tick(index: number): void {
  Reflect.set(globalThis, '__mutG', index);
}

function compileNext(source: string): string {
  const { code } = compile(source, { preset: 'react', filename: 'input.jsx' });
  return code.replace(/["']forgetti\/runtime["']/, JSON.stringify(RUNTIME));
}

function getHtml(results: StepResult[]): string[] {
  const html: string[] = [];
  for (const step of results) {
    html.push(step.html);
  }
  return html;
}

function getCounts(results: StepResult[], key: string): number[] {
  const counts: number[] = [];
  for (const step of results) {
    counts.push(step.counts[key] ?? 0);
  }
  return counts;
}

/** Renders the source plain and compiled, checks the HTML matches, and returns both runs. */
async function expectPlain(
  source: string,
  name: string,
  steps: Props[],
): Promise<{ code: string; plain: StepResult[]; next: StepResult[] }> {
  const code = compileNext(source);
  const plain = await runSteps(await loadModule(source), name, steps, tick);
  const next = await runSteps(await loadModule(code), name, steps, tick);
  expect(getHtml(next), code).toEqual(getHtml(plain));
  return { code, plain, next };
}

const same = { text: 'a' };
const steps: Props[] = [same, same, { text: 'b' }];

const CHILD = `import { memo } from 'react';
import { bump } from './counter.js';
const Child = memo(function Child({ opts }) {
  bump('Child');
  return <i>{String(opts.color)}</i>;
});
`;

describe('rule D: a kept default parameter', () => {
  it('keeps a destructured default for a memo child across renders', async () => {
    const { code, plain, next } = await expectPlain(
      `${CHILD}export function P({ text, opts = {} }) {
  return <div>{text}<Child opts={opts} /></div>;
}
`,
      'P',
      steps,
    );
    expect(code).toContain('if (opts === void 0)');
    expect(code).toContain('{ text, opts = void 0 }');
    expect(getCounts(plain, 'Child')).toEqual([1, 1, 1]);
    expect(getCounts(next, 'Child')).toEqual([1, 0, 0]);
  });

  it('uses a passed value as plain does', async () => {
    const color = { color: 'red' };
    await expectPlain(
      `${CHILD}export function P({ text, opts = {} }) {
  return <div>{text}<Child opts={opts} /></div>;
}
`,
      'P',
      [{ text: 'a' }, { text: 'a', opts: color }, { text: 'a', opts: color }, { text: 'a' }],
    );
  });

  it('keeps a hook default that a same-module helper spreads and reads', async () => {
    const { code, plain, next } = await expectPlain(
      `import { bump } from './counter.js';
const LIMITS = { a: 1, b: Infinity };
function merge(items, options) {
  bump('merge');
  return items.map((item) => ({ ...options, ...options[item], limit: options[item]?.limit || LIMITS[item] }));
}
function useMerged(items, options = {}) {
  return { list: merge(items, options) };
}
const ITEMS = ['a', 'b'];
export function P({ text }) {
  const merged = useMerged(ITEMS);
  return <div>{text}{merged.list.length}</div>;
}
`,
      'P',
      steps,
    );
    expect(code).toContain('if (options === void 0)');
    expect(getCounts(plain, 'merge')).toEqual([1, 1, 1]);
    expect(getCounts(next, 'merge')).toEqual([1, 0, 0]);
  });

  it('keeps a default of an expression-bodied arrow component', async () => {
    const { code, next } = await expectPlain(
      `${CHILD}export const P = ({ text, opts = { color: 'blue' } }) => <div>{text}<Child opts={opts} /></div>;
`,
      'P',
      steps,
    );
    expect(code).toContain('if (opts === void 0)');
    expect(getCounts(next, 'Child')).toEqual([1, 0, 0]);
  });
});

describe('rule D: a default that may change stays fresh', () => {
  it('renders a default changed in render as plain does', async () => {
    const { code } = await expectPlain(
      `function useCount(opts = {}) {
  opts.n = (opts.n || 0) + 1;
  return { n: opts.n };
}
export function P({ text }) {
  const count = useCount();
  return <b>{text}{count.n}</b>;
}
`,
      'P',
      steps,
    );
    expect(code).not.toContain('void 0');
  });

  it('renders a default changed by a same-module helper as plain does', async () => {
    const { code } = await expectPlain(
      `function touch(o) {
  o.n = (o.n || 0) + 1;
  return o.n;
}
export function P({ text, opts = {} }) {
  return <b>{text}{touch(opts)}</b>;
}
`,
      'P',
      steps,
    );
    expect(code).not.toContain('void 0');
  });

  it('renders a default passed to an unknown call as plain does', async () => {
    Reflect.set(globalThis, '__mutTouch', (o: { n?: number }) => {
      o.n = (o.n ?? 0) + 1;
      return o.n;
    });
    const { code } = await expectPlain(
      `export function P({ text, opts = [] }) {
  return <b>{text}{globalThis.__mutTouch(opts)}</b>;
}
`,
      'P',
      steps,
    );
    expect(code).not.toContain('void 0');
  });

  it('renders a hook default that the caller changes as plain does', async () => {
    const { code } = await expectPlain(
      `function useOpts(opts = {}) {
  return opts;
}
export function P({ text }) {
  const opts = useOpts();
  opts.n = (opts.n || 0) + 1;
  return <b>{text}{opts.n}</b>;
}
`,
      'P',
      steps,
    );
    expect(code).not.toContain('void 0');
  });

  it('leaves a default that a handler changes fresh', () => {
    const code = compileNext(`import { useCallback } from 'react';
function useMark(opts = {}) {
  const mark = useCallback(() => { opts.n = 1; }, []);
  return { mark, seen: opts.n };
}
export function P({ text }) {
  const { mark, seen } = useMark();
  return <button onClick={mark}>{text}{seen}</button>;
}
`);
    expect(code).not.toContain('void 0');
  });

  it('leaves a default that a later default reads in place', () => {
    const code = compileNext(`export function useP(a = {}, b = a) {
  return { a, b };
}
`);
    expect(code).not.toContain('void 0');
  });

  it('leaves a default that holds a closure or reads a name in place', () => {
    const code = compileNext(`const BASE = 1;
export function useP(a = { f: () => 1 }, b = { n: BASE }) {
  return { a, b };
}
`);
    expect(code).not.toContain('void 0');
  });
});

describe('review: writes the escape check must see', () => {
  const SHOW = `function Show({ text }) { return <i>{text}{S.n}</i>; }
`;

  it('F1: renders a module object changed through a destructuring target as plain does', async () => {
    await expectPlain(
      `const S = { n: 0 };
${SHOW}export function P({ text }) {
  ({ n: S.n } = { n: S.n + 1 });
  return <div><Show text={text} /></div>;
}
`,
      'P',
      steps,
    );
  });

  it('F1: renders a module object changed through an array target as plain does', async () => {
    await expectPlain(
      `const S = { n: 0 };
${SHOW}export function P({ text }) {
  [S.n] = [S.n + 1];
  return <div><Show text={text} /></div>;
}
`,
      'P',
      steps,
    );
  });

  it('F1: renders a kept default changed by a for-of head as plain does', async () => {
    await expectPlain(
      `function useBox(box = {}) {
  for (box.n of [(box.n || 0) + 1]) {}
  return box.n;
}
export function P({ text }) {
  const n = useBox();
  return <b>{text}{n}</b>;
}
`,
      'P',
      steps,
    );
  });

  it('F1: renders a kept default changed by a for-in head in an effect as plain does', async () => {
    await expectPlain(
      `import { useLayoutEffect } from 'react';
function useBox(box = {}) {
  useLayoutEffect(() => { for (box.k in { x: 1 }) {} });
  return String(box.k);
}
export function P({ text }) {
  const k = useBox();
  return <b>{text}{k}</b>;
}
`,
      'P',
      steps,
    );
  });

  it('F2: renders a kept default used as a host ref as plain does', async () => {
    await expectPlain(
      `export function P({ text, box = {} }) {
  return <div ref={box}>{text}{String(box.current !== undefined)}</div>;
}
`,
      'P',
      steps,
    );
  });

  it('F3: renders a kept default kept by useRef and changed in an effect as plain does', async () => {
    await expectPlain(
      `import { useLayoutEffect, useRef } from 'react';
function useBox(box = {}) {
  const r = useRef(box);
  useLayoutEffect(() => { r.current.n = (r.current.n || 0) + 1; });
  return String(box.n);
}
export function P({ text }) {
  const n = useBox();
  return <b>{text}{n}</b>;
}
`,
      'P',
      steps,
    );
  });

  it('F3: leaves a kept default passed to an import in place', () => {
    const code = compileNext(`import { bumpN } from './writer.js';
function useBox(box = {}) {
  bumpN(box);
  return { n: box.n };
}
export function P({ text }) {
  const box = useBox();
  return <b>{text}{box.n}</b>;
}
`);
    expect(code).not.toContain('void 0');
  });

  it('F4: renders a module array changed through a read method callback as plain does', async () => {
    await expectPlain(
      `const L = [0];
function Show({ text }) { return <i>{text}{L.length}</i>; }
export function P({ text }) {
  L.forEach((v, i, a) => { if (i === 0) a.push(1); });
  return <div><Show text={text} /></div>;
}
`,
      'P',
      steps,
    );
  });
});

describe('review round 2: callbacks the check cannot resolve', () => {
  const USE = `export function P({ text }) {
  const n = useList();
  return <b>{text}{n}</b>;
}
`;

  it('R2-F1: renders a kept default given to a member callback as plain does', async () => {
    await expectPlain(
      `const helpers = { third(v, i, a) { if (i === 0) a.push(1); } };
function useList(list = [0]) {
  list.forEach(helpers.third);
  return list.length;
}
${USE}`,
      'P',
      steps,
    );
  });

  it('R2-F1: renders a kept default given to a bound callback as plain does', async () => {
    await expectPlain(
      `function third(v, i, a) { if (i === 0) a.push(1); }
function useList(list = [0]) {
  list.forEach(third.bind(null));
  return list.length;
}
${USE}`,
      'P',
      steps,
    );
  });

  it('R2-F1: leaves a kept default given to an imported callback in place', () => {
    const code = compileNext(`import { pushThird } from './writer.js';
function useList(list = [0]) {
  list.forEach(pushThird);
  return { n: list.length };
}
export function P({ text }) {
  const list = useList();
  return <b>{text}{list.n}</b>;
}
`);
    expect(code).not.toContain('void 0');
  });

  it('R2-F2: renders a kept default changed by a JSON.stringify replacer as plain does', async () => {
    await expectPlain(
      `function useBox(box = {}) {
  JSON.stringify(box, (k, v) => { if (k === '') { v.n = (v.n || 0) + 1; } return v; });
  return box.n;
}
export function P({ text }) {
  const n = useBox();
  return <b>{text}{n}</b>;
}
`,
      'P',
      steps,
    );
  });
});

describe('shallow literals in the escape check', () => {
  it('renders a module object whose member is set to an object at load as plain does', async () => {
    // `T.b` is an object, so `T[k]` handed out by `grab` can change it.
    await expectPlain(
      `const T = { a: 1 };
T.b = { n: 0 };
function grab(k) { return { v: T[k] }; }
function Show({ k }) { const r = grab(k); return <b>{r.v.n}</b>; }
export function P({ k, text }) {
  const r = grab(k);
  r.v.n++;
  return <div>{text}<Show k={k} /></div>;
}
`,
      'P',
      [
        { k: 'b', text: 'a' },
        { k: 'b', text: 'a' },
        { k: 'b', text: 'b' },
      ],
    );
  });

  it('still caches a call that copies members of a module object of primitives', () => {
    const code = compileNext(`import { bump } from './counter.js';
const T = { a: 1, b: 2 };
function grab(k) { bump('grab'); return { v: T[k], ...T }; }
export function P({ k }) {
  const r = grab(k);
  return <div>{r.v}</div>;
}
`);
    expect(code).toContain('grab(k)');
    expect(code).toMatch(/Object\.is\(\$\[\d\], k\)/);
  });
});
