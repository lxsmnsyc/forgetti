import path from 'node:path';
import { describe, expect, it } from 'vitest';
import forgettiPlugin from '../src';

const SOURCE = `
import { useState } from 'react';
export function Counter(props) {
  const [count] = useState(0);
  return <p title={props.title}>{props.label + count}</p>;
}
`;

type Transform = (code: string, id: string) => { code: string } | undefined;

function getTransform(): Transform {
  const { transform } = forgettiPlugin({ preset: 'react' });
  if (typeof transform !== 'function') {
    throw new TypeError('transform is not a function');
  }
  // The hook never reads `this`, so the test calls it without a plugin context.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return transform as unknown as Transform;
}

describe('rollup-plugin-forgetti', () => {
  const transform = getTransform();
  const file = path.join(process.cwd(), 'src/Counter.jsx');

  it('compiles a module in the default include', () => {
    expect(transform(SOURCE, file)?.code).toContain('useCache(useRef');
  });

  it('compiles a module whose id has a query', () => {
    expect(transform(SOURCE, `${file}?v=1`)?.code).toContain('useCache(useRef');
  });

  it('skips a module outside the default include', () => {
    expect(transform(SOURCE, path.join(process.cwd(), 'lib/Counter.jsx'))).toBeUndefined();
  });

  it('returns nothing for a module with nothing to cache', () => {
    expect(transform('export const a = 1;', file)).toBeUndefined();
  });
});
