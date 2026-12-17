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
  return code.replace(/["']forgetti\/runtime["']/, JSON.stringify(RUNTIME));
}

async function expectPlain(source: string, name: string, steps: Props[]): Promise<void> {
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
  expect(nextHtml, code).toEqual(plainHtml);
}

const same = { text: 'a', other: 1 };
const steps: Props[] = [same, same, { text: 'a', other: 2 }];

const LABEL = `import { forwardRef } from 'react';
const Label = forwardRef(({ text }, ref) => <span ref={ref}>{text}</span>);
`;

const VIEW = `import { memo } from 'react';
function Impure() { return <b>{globalThis.__mutG}</b>; }
const View = memo(function View() { return <i>v</i>; });
`;

describe('review F1: a member tag on a wrapper', () => {
  it('renders a member tag set at the top level as plain does', async () => {
    await expectPlain(
      `${VIEW}View.Item = Impure;
export function P({ other }) { return <div>{other}<View.Item /></div>; }
`,
      'P',
      steps,
    );
  });

  it('renders a member tag reached through a same-module child as plain does', async () => {
    await expectPlain(
      `${VIEW}View.Item = Impure;
function Mid() { return <p><View.Item /></p>; }
export function P({ other }) { return <div>{other}<Mid /></div>; }
`,
      'P',
      steps,
    );
  });

  it('renders a member tag set by a top-level Object.assign as plain does', async () => {
    await expectPlain(
      `${VIEW}Object.assign(View, { Item: Impure });
export function P({ other }) { return <div>{other}<View.Item /></div>; }
`,
      'P',
      steps,
    );
  });

  it('still caches a member tag that holds a pure component', () => {
    const code = compileNext(`import { memo } from 'react';
function Pure({ text }) { return <b>{text}</b>; }
const View = memo(function View() { return <i>v</i>; });
View.Item = Pure;
export function P({ text, other }) {
  return <div>{other}<p><View.Item text={text} /></p></div>;
}
`);
    expect(code).toMatch(/\$\[\d+\] = <p><View\.Item text=\{text\} \/><\/p>/);
  });
});

describe('review F2: writes through an alias or a helper', () => {
  const LABEL_EXTRA = `import { forwardRef } from 'react';
const Label = forwardRef(({ text }, ref) => <span ref={ref}>{text}:{Label.extra}</span>);
Label.extra = 0;
`;

  it('renders a write through a local alias in render as plain does', async () => {
    await expectPlain(
      `${LABEL_EXTRA}export function P({ text }) {
  const alias = Label;
  alias.extra = globalThis.__mutG;
  return <div><b>{Label.extra}</b><Label text={text} /></div>;
}
`,
      'P',
      steps,
    );
  });

  it('renders a write through a same-module helper as plain does', async () => {
    await expectPlain(
      `${LABEL_EXTRA}function setExtra(c, v) { c.extra = v; }
export function P({ text }) {
  setExtra(Label, globalThis.__mutG);
  return <div><b>{Label.extra}</b><Label text={text} /></div>;
}
`,
      'P',
      steps,
    );
  });

  it('renders a helper write on a plain function component as plain does', async () => {
    await expectPlain(
      `function Label({ text }) { return <span>{text}:{String(Label.extra)}</span>; }
function setExtra(c, v) { c.extra = v; }
export function P({ text }) {
  setExtra(Label, globalThis.__mutG);
  return <div><Label text={text} /></div>;
}
`,
      'P',
      steps,
    );
  });

  it('still caches a wrapper passed to a helper that only reads it', () => {
    const code = compileNext(`${LABEL}Label.displayName = 'Label';
function isLabel(el, type) { return el.type === type; }
export function P({ text, other, child }) {
  const has = isLabel(child, Label);
  return <div>{other}{String(has)}<Label text={text} /></div>;
}
`);
    expect(code).toMatch(/\$\[\d+\] = <Label text=\{text\} \/>/);
  });
});

describe('rule A: wrapper identity', () => {
  it('caches the element of a forwardRef wrapper with a top-level displayName write', () => {
    const code = compileNext(`${LABEL}Label.displayName = 'Label';
export function Parent({ text, other }) {
  return <div>{other}<Label text={text} /></div>;
}
`);
    expect(code).toMatch(/\$\[\d+\] = <Label text=\{text\} \/>/);
  });

  it('caches the element when another module code reads a member', () => {
    const code = compileNext(`${LABEL}Label.displayName = 'Label';
export function Parent({ text, other }) {
  return <div title={Label.displayName}>{other}<Label text={text} /></div>;
}
`);
    expect(code).toMatch(/\$\[\d+\] = <Label text=\{text\} \/>/);
  });

  it('does not cache the element when the top-level write is conditional', () => {
    const code = compileNext(`${LABEL}if (globalThis.dev) { Label.displayName = 'Label'; }
export function Parent({ text, other }) {
  return <div>{other}<Label text={text} /></div>;
}
`);
    expect(code).not.toMatch(/= <Label text=\{text\} \/>/);
  });

  it('does not cache the element when a member is handed to a call', () => {
    const code = compileNext(`${LABEL}Label.extra = {};
register(Label.extra);
export function Parent({ text, other }) {
  return <div>{other}<Label text={text} /></div>;
}
`);
    expect(code).not.toMatch(/= <Label text=\{text\} \/>/);
  });

  it('renders a member written in render as plain does', async () => {
    await expectPlain(
      `${LABEL}Label.displayName = 'Label';
export function Parent({ text }) {
  Label.step = globalThis.__mutG;
  return <div><b>{String(Label.step)}</b><Label text={text} /></div>;
}
`,
      'Parent',
      steps,
    );
  });

  it('renders a nested member changed by Object.assign in render as plain does', async () => {
    await expectPlain(
      `${LABEL}Label.box = { v: 0 };
const values = { v: 0 };
export function Parent({ text }) {
  values.v = globalThis.__mutG;
  Object.assign(Label.box, values);
  return <div><b>{String(Label.box.v)}</b><Label text={text} /></div>;
}
`,
      'Parent',
      steps,
    );
  });

  it('renders a function member changed by Object.assign in render as plain does', async () => {
    await expectPlain(
      `function Item({ text }) { return <span>{text}</span>; }
Item.box = { v: 0 };
const values = { v: 0 };
export function Parent({ text }) {
  values.v = globalThis.__mutG;
  Object.assign(Item.box, values);
  return <div><b>{String(Item.box.v)}</b><Item text={text} /></div>;
}
`,
      'Parent',
      steps,
    );
  });
});

describe('rule B: a fresh literal in a component prop', () => {
  it('gives the literal its own block keyed on its own inputs', () => {
    const code =
      compileNext(`function Table({ columns, page }) { return <p>{columns.length}{page}</p>; }
export function List({ title, page }) {
  return <Table columns={[{ title, Cell() { return <i>{title}</i>; } }]} page={page} />;
}
`);
    expect(code).toMatch(/if \(!Object\.is\(\$\[0\], title\)\) \{ \$\[1\] = \[/);
    expect(code).toMatch(/columns=\{\$\[1\]\}/);
  });

  it('gives a literal in a host element no block of its own', () => {
    const code = compileNext(`export function Box({ color, text }) {
  return <div style={{ color }}>{text}</div>;
}
`);
    expect(code).not.toMatch(/\] = \{ color \}/);
  });

  it('renders a literal whose method reads a changing local as plain does', async () => {
    await expectPlain(
      `function Show({ o }) { return <i>{String(o.get())}</i>; }
export function Parent({ text }) {
  const step = globalThis.__mutG;
  return <div>{text}<Show o={{ get() { return step; } }} /></div>;
}
`,
      'Parent',
      steps,
    );
  });

  it('renders a literal holding a local changed before the element as plain does', async () => {
    await expectPlain(
      `function Show({ o }) { return <i>{String(o.a.v)}</i>; }
export function Parent({ text }) {
  const a = { v: 0 };
  a.v = globalThis.__mutG;
  return <div>{text}<Show o={{ a }} /></div>;
}
`,
      'Parent',
      steps,
    );
  });
});

describe('rule C: new Date(x) reads no clock', () => {
  it('caches an element whose child formats a date with new Date(x)', () => {
    const code = compileNext(`function format(value) { return new Date(value).toISOString(); }
function Day({ at }) { return <i>{format(at)}</i>; }
export function Parent({ at, other }) {
  return <div>{other}<Day at={at} /></div>;
}
`);
    expect(code).toMatch(/\$\[\d+\] = <Day at=\{at\} \/>/);
  });

  for (const value of ['new Date()', 'new Date(...args)', 'new Date(Date())', 'Date.now()']) {
    it(`does not cache ${value}`, () => {
      const code = compileNext(`export function Parent({ args, other }) {
  const at = ${value};
  return <div>{other}<p>{at}</p></div>;
}
`);
      expect(code).toContain(`const at = ${value};`);
    });
  }
});
