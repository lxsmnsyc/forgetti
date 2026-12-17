import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { parseAndScope } from '../../src/parse';

const CORPUS = join(import.meta.dirname, '../../../../benchmarks/corpus/base');

/** Names of the units that are not skipped, in source order. */
function findUnits(code: string, preset: 'react' | 'preact' = 'react'): string[] {
  const result = parseAndScope(code, { filename: 'input.jsx', preset });
  return result.units
    .filter((unit) => !unit.skip)
    .sort((a, b) => a.node.start - b.node.start)
    .map((unit) => unit.name);
}

// The snapshot and the expectations below are the units forgetti 0.8 found on the same code.
describe('units on the base corpus', () => {
  const entries = readdirSync(CORPUS, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  );

  it('has corpus files', ({ expect }) => {
    expect(entries.length).toBeGreaterThanOrEqual(15);
  });

  for (const entry of entries) {
    it(entry.name, ({ expect }) => {
      const code = readFileSync(join(CORPUS, entry.name, 'input.jsx'), 'utf8');
      const units = findUnits(code);
      expect(units.length).toBeGreaterThan(0);
      expect(units).toMatchSnapshot();
    });
  }
});

const CASES: Record<string, [code: string, units: string[]]> = {
  'function declaration': [`function Foo() { return 1; }`, ['Foo']],
  'lowercase function': [`function foo() { return 1; }`, []],
  hook: [`function useThing(a) { return a; }`, ['useThing']],
  'arrow in const': [`const Foo = (props) => props.a;`, ['Foo']],
  'function expression in let': [`let Foo = function () { return 1; };`, ['Foo']],
  'named function expression': [`const foo = function Bar() { return 1; };`, ['Bar']],
  'function expression named after a lowercase variable': [
    `const x = function useX() {};`,
    ['useX'],
  ],
  'async and generator': [
    `async function Foo() {} function* Bar() {} const Baz = async () => {};`,
    [],
  ],
  'memo HOC': [`import { memo } from 'react'; const Foo = memo((props) => props.a);`, ['Foo']],
  'forwardRef HOC with a lowercase variable': [
    `import { forwardRef } from 'react'; const x = forwardRef(function (props, ref) { return null; });`,
    ['x'],
  ],
  'nested HOCs': [
    `import { memo, forwardRef } from 'react'; export default memo(forwardRef((p, r) => null));`,
    ['default'],
  ],
  'renamed HOC import': [`import { memo as m } from 'react'; const a = m(() => null);`, ['a']],
  'namespace HOC': [`import * as React from 'react'; const a = React.memo(() => null);`, ['a']],
  'default import is not a namespace': [
    `import React from 'react'; const a = React.memo(() => null);`,
    [],
  ],
  'HOC from another module': [`import { memo } from 'other'; const a = memo(() => null);`, []],
  'shadowed HOC': [
    `import { memo } from 'react'; function f(memo) { return memo(() => null); }`,
    [],
  ],
  'HOC called with a reference': [
    `import { memo } from 'react'; function x() {} const a = memo(x);`,
    [],
  ],
  'nested component': [
    `function Outer() { function Inner() { return 1; } return Inner; }`,
    ['Outer', 'Inner'],
  ],
  'object method and class method': [`const o = { Foo() {} }; class K { Bar() {} }`, []],
  'skip on function declaration': [
    `/* @forgetti skip */\nfunction Foo() {}\nfunction Bar() {}`,
    ['Bar'],
  ],
  'skip on variable declaration': [`/* @forgetti skip */\nconst Foo = () => null;`, []],
  'skip as a line comment': [`// @forgetti skip\nfunction Foo() {}`, []],
  'unrelated comment': [`/* hello */\nfunction Foo() {}`, ['Foo']],
};

describe('units on edge cases', () => {
  for (const [name, [code, units]] of Object.entries(CASES)) {
    it(name, ({ expect }) => {
      expect(findUnits(code)).toEqual(units);
    });
  }

  // The hook filter is `^use[A-Z0-9]`, so a digit after `use` is a hook.
  it('accepts a digit after use', ({ expect }) => {
    expect(findUnits(`function use2(a) { return a; }`)).toEqual(['use2']);
  });

  it('uses the preact HOC source', ({ expect }) => {
    const code = `import { memo } from 'preact/compat'; const A = memo(() => null);`;
    expect(findUnits(code, 'preact')).toEqual(['A']);
    expect(findUnits(code, 'react')).toEqual([]);
  });
});

describe('unit fields', () => {
  it('names and kinds', ({ expect }) => {
    const code = `
import { memo, forwardRef } from 'react';
function Foo() {}
const useBar = () => {};
const Baz = memo(function () {});
export default forwardRef(() => null);
const Named = memo(function Inner() {});
`;
    const { units } = parseAndScope(code, { filename: 'input.jsx', preset: 'react' });
    expect(units.map((unit) => [unit.id, unit.kind, unit.name])).toEqual([
      [0, 'component', 'Foo'],
      [1, 'hook', 'useBar'],
      [2, 'component', 'Baz'],
      [3, 'component', 'default'],
      [4, 'component', 'Inner'],
    ]);
  });

  it('keeps skipped units with skip set', ({ expect }) => {
    const code = `/* @forgetti skip */\nexport function Foo() {}\nexport const Bar = () => null;`;
    const { units } = parseAndScope(code, { filename: 'input.jsx', preset: 'react' });
    expect(units.map((unit) => [unit.name, unit.skip])).toEqual([
      ['Foo', true],
      ['Bar', false],
    ]);
  });

  it('does not carry a skip comment into a nested function', ({ expect }) => {
    const code = `import { memo } from 'react';\n/* @forgetti skip */\nconst useX = () => memo(() => null);`;
    const { units } = parseAndScope(code, { filename: 'input.jsx', preset: 'react' });
    expect(units.map((unit) => [unit.name, unit.skip])).toEqual([
      ['useX', true],
      ['anonymous', false],
    ]);
  });

  it('applies a skip comment between export and the declaration', ({ expect }) => {
    const code = `export /* @forgetti skip */ function Foo() {}`;
    const { units } = parseAndScope(code, { filename: 'input.jsx', preset: 'react' });
    expect(units[0].skip).toBe(true);
  });

  it('accepts a custom preset', ({ expect }) => {
    const code = `function Foo() {} function $bar() {}`;
    const { units } = parseAndScope(code, {
      filename: 'input.jsx',
      preset: {
        filters: { component: { source: '^\\$', flags: '' } },
        runtime: { useRef: { kind: 'named', name: 'useRef', source: 'react' } },
        imports: { hooks: [], hocs: [] },
      },
    });
    expect(units.map((unit) => unit.name)).toEqual(['$bar']);
  });

  it('throws on a parse error', ({ expect }) => {
    expect(() => parseAndScope('const = 1;', { filename: 'input.js', preset: 'react' })).toThrow(
      /\(at \d+\)$/,
    );
  });
});
