import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compile } from '../../../src/next';
import type { Props } from './harness';
import { RUNTIME, loadModule, prepareOutDir, removeOutDir, runSteps } from './harness';

beforeAll(prepareOutDir);
afterAll(removeOutDir);

// The mutation check's clock: a global the test moves before every step.
function tick(index: number): void {
  Reflect.set(globalThis, '__mutG', index);
}

function compileNext(source: string): string {
  const { code } = compile(source, { preset: 'react', filename: 'input.jsx' });
  // The test modules load the runtime from source, not from the package export.
  return code.replace(/["']forgetti\/runtime["']/, JSON.stringify(RUNTIME));
}

/** Renders `source` uncompiled and compiled, and returns both HTML lists and the compiled code. */
async function renderBoth(
  source: string,
  name: string,
  steps: Props[],
): Promise<{ plain: string[]; next: string[]; code: string }> {
  const code = compileNext(source);
  const plain = await runSteps(await loadModule(source), name, steps, tick);
  const next = await runSteps(await loadModule(code), name, steps, tick);
  const plainHtml: string[] = [];
  const nextHtml: string[] = [];
  for (const step of plain) {
    plainHtml.push(step.html);
  }
  for (const step of next) {
    nextHtml.push(step.html);
  }
  return { plain: plainHtml, next: nextHtml, code };
}

const same = { ids: [1, 2] };
const steps: Props[] = [same, same, same];

describe('cause A: a call result changed after the call', () => {
  it('renders a write into a map result as plain does', async () => {
    const source = `export function Shop({ ids }) {
  const r = ids.map((x) => ({ x }));
  r.k = (r.k | 0) + 1;
  return <p title={globalThis.__mutG}>{r.k}</p>;
}
`;
    const { plain, next, code } = await renderBoth(source, 'Shop', steps);
    expect(next, code).toEqual(plain);
  });

  it('renders a mutating method call on a map result as plain does', async () => {
    const source = `export function Shop({ ids }) {
  const r = ids.map((x) => ({ x }));
  r.push(r.length);
  return <p title={globalThis.__mutG}>{r.length}</p>;
}
`;
    const { plain, next, code } = await renderBoth(source, 'Shop', steps);
    expect(next, code).toEqual(plain);
  });

  it('renders a map result passed to an unknown call as plain does', async () => {
    const source = `function touch(list) { list.k = (list.k | 0) + 1; }
export function Shop({ ids }) {
  const r = ids.map((x) => ({ x }));
  touch(r);
  return <p title={globalThis.__mutG}>{r.k}</p>;
}
`;
    const { plain, next, code } = await renderBoth(source, 'Shop', steps);
    expect(next, code).toEqual(plain);
  });
});

describe('cause C: a method call on a module object in a map callback', () => {
  it('renders a module method read inside map as plain does', async () => {
    const source = `function Footer({ ids }) {
  return <ul>{['a', 'b'].map((p) => <li key={p}>{o.read()}</li>)}{ids.length}</ul>;
}
export function App({ ids }) {
  return <div><Footer ids={ids} /></div>;
}
const o = { read() { return globalThis.__mutG; } };
`;
    const { plain, next, code } = await renderBoth(source, 'App', steps);
    expect(next, code).toEqual(plain);
  });

  it('still caches a child that maps a module array', () => {
    const code = compileNext(`const PATHS = ['a', 'b'];
function Footer({ ids }) {
  return <ul>{PATHS.map((p) => <li key={p}>{p}</li>)}{ids.length}</ul>;
}
export function App({ ids }) {
  return <div><Footer ids={ids} /></div>;
}
`);
    expect(code).toContain('<div><Footer ids={ids} /></div>; $[0] = ids;');
  });
});

describe('cause D: a same-module child with an impure render', () => {
  const hazards: [string, string][] = [
    ['global', 'const X = (p) => <i>{globalThis.__mutG}</i>;'],
    ['free global', 'const X = (p) => <i>{__mutG}</i>;'],
    ['Date.now', 'const X = (p) => <i>{Date.now() > 0 ? globalThis.__mutG : 0}</i>;'],
    ['new Date', 'const X = (p) => <i>{new Date().getTime() > 0 ? globalThis.__mutG : 0}</i>;'],
    [
      'ref.current',
      `import { useRef } from 'react';
function X(p) {
  const r = useRef(0);
  r.current += 1;
  return <i>{r.current}</i>;
}`,
    ],
    ['own member write', 'function X(p) { X.n = (X.n | 0) + 1; return <i>{X.n}</i>; }'],
    [
      'an impure grandchild',
      `function Z() { return <b>{globalThis.__mutG}</b>; }
function X(p) { return <i><Z /></i>; }`,
    ],
    [
      'an impure forwardRef grandchild',
      `import { forwardRef } from 'react';
const Z = forwardRef(function Z(props, ref) { return <b ref={ref}>{globalThis.__mutG}</b>; });
function X(p) { return <i><Z /></i>; }`,
    ],
    [
      'a class static method',
      `class S { static read() { return globalThis.__mutG; } }
function X(p) { return <i>{S.read()}</i>; }`,
    ],
    [
      'a method set on a function',
      `function o() {}
o.read = () => globalThis.__mutG;
function X(p) { return <i>{o.read()}</i>; }`,
    ],
    [
      'an impure class component grandchild',
      `import { Component } from 'react';
class C extends Component { render() { return <b>{globalThis.__mutG}</b>; } }
function X(p) { return <i><C /></i>; }`,
    ],
    [
      'an impure member tag grandchild',
      `function Imp() { return <b>{globalThis.__mutG}</b>; }
const UI = { Item: Imp };
function X(p) { return <i><UI.Item /></i>; }`,
    ],
    [
      'an impure HOC grandchild',
      `function Imp() { return <b>{globalThis.__mutG}</b>; }
function hoc(Inner) { return (props) => <Inner {...props} />; }
const W = hoc(Imp);
function X(p) { return <i><W /></i>; }`,
    ],
    [
      'an own member write through Object.assign',
      'function X(p) { Object.assign(X, { n: (X.n | 0) + 1 }); return <i>{X.n}</i>; }',
    ],
  ];

  it('re-renders an impure class component child', async () => {
    const source = `import { Component } from 'react';
class C extends Component { render() { return <b>{globalThis.__mutG}</b>; } }
export function P({ ids }) {
  return <div><C ids={ids} /></div>;
}
`;
    const { plain, next, code } = await renderBoth(source, 'P', steps);
    expect(next, code).toEqual(plain);
  });

  for (const [label, child] of hazards) {
    it(`re-renders a child that reads ${label}`, async () => {
      const source = `${child}
export function P({ ids }) {
  return <div><X ids={ids} /></div>;
}
`;
      const { plain, next, code } = await renderBoth(source, 'P', steps);
      expect(next, code).toEqual(plain);
    });
  }

  it('does not cache the element of a child that calls a function from its props', () => {
    const code = compileNext(`import { useCallback } from 'react';
function X({ read }) { return <b>{read()}</b>; }
function Y(props) { return <b>{props.read()}</b>; }
export function P({ ids }) {
  const read = useCallback(() => globalThis.__mutG, []);
  return <div><X ids={ids} read={read} /><Y ids={ids} read={read} /></div>;
}
`);
    expect(code).not.toContain('= <div><X ids={ids} read={read} />');
    expect(code).not.toContain('<Y ids={ids} read={read} /></div>; $[');
  });

  it('still caches a child that calls a prop only in an event handler', () => {
    const code =
      compileNext(`function X({ onPick, ids }) { return <b onClick={() => onPick(ids)}>{ids.length}</b>; }
export function P({ ids, onPick }) {
  return <div><X ids={ids} onPick={onPick} /></div>;
}
`);
    expect(code).toContain('<div><X ids={ids} onPick={onPick} /></div>; $[');
  });

  it('still caches a pure class component child', () => {
    const code = compileNext(`import { Component } from 'react';
class C extends Component { render() { return <i>{this.props.ids.length}</i>; } }
export function P({ ids }) {
  return <div><C ids={ids} /></div>;
}
`);
    expect(code).toContain('<div><C ids={ids} /></div>; $[0] = ids;');
  });

  it('still caches a pure same-module child', () => {
    const code = compileNext(`function X({ ids }) { return <i>{ids.length}</i>; }
export function P({ ids }) {
  return <div><X ids={ids} /></div>;
}
`);
    expect(code).toContain('Object.is($[0], ids)');
  });

  it('still caches a memo child with an impure render', () => {
    const code = compileNext(`import { memo } from 'react';
const X = memo(function X({ ids }) { return <i>{globalThis.__mutG}</i>; });
export function P({ ids }) {
  return <div><X ids={ids} /></div>;
}
`);
    expect(code).toContain('Object.is($[0], ids)');
  });
});
