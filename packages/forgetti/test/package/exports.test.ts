import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'tsdown';
import { describe, expect, it } from 'vitest';
import * as api from '../../src';
import config from '../../tsdown.config';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENTRY = path.resolve(HERE, '../../src/index.ts');

// Built inside the package, so the output resolves `magic-string` and `oxc-parser`
// from the package's own node_modules.
const OUT_DIR = path.join(HERE, '.out', `${process.pid}`);

const SOURCE = `
import { useState } from 'react';
export function Counter(props) {
  const [count] = useState(0);
  return <p title={props.title}>{props.label + count}</p>;
}
`;

describe('package entry', () => {
  it('exports compile and PRESETS only', () => {
    expect(Object.keys(api).sort()).toEqual(['PRESETS', 'compile']);
  });

  // A default import of an ESM-only dependency builds to `require(...).default`, which is
  // the whole module in CJS. This loads the CJS build and runs it.
  it('compiles a component from the CJS build', async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    try {
      await build({
        ...config,
        config: false,
        entry: { index: ENTRY },
        outDir: OUT_DIR,
        format: 'cjs',
        dts: false,
        sourcemap: false,
        logLevel: 'silent',
      });
      const require = createRequire(import.meta.url);
      // The CJS build has the same exports as `src/index.ts`.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const built = require(path.join(OUT_DIR, 'index.cjs')) as typeof api;
      const result = built.compile(SOURCE, {
        preset: 'react',
        filename: 'counter.jsx',
        sourceMap: true,
      });
      expect(result.code).toContain("from 'forgetti/runtime'");
      expect(result.code).toContain('useCache(useRef');
      expect(result.map).not.toBeNull();
    } finally {
      rmSync(OUT_DIR, { recursive: true, force: true });
    }
  });
});
