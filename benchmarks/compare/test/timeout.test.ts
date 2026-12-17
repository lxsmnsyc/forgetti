import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { collect } from '../src/collect.ts';
import { readCase } from '../src/corpus.ts';
import { OUT_DIR } from '../src/loader.ts';
import { findDifferences, getCell } from '../src/metrics.ts';
import type { CorpusCase } from '../src/types.ts';

const SCENARIOS = `export default [
  {
    name: 'Probe',
    props: { hang: false, n: 1 },
    steps: [{ name: 'spin', props: { hang: true, n: 2 } }],
  },
];
`;

function writeCase(name: string, input: string): CorpusCase {
  const dir = path.join(OUT_DIR, 'timeout-fixture', name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'input.jsx'), input);
  fs.writeFileSync(path.join(dir, 'scenarios.js'), SCENARIOS);
  fs.writeFileSync(
    path.join(dir, 'meta.json'),
    JSON.stringify({ source: 'written', license: 'n/a', targets: ['react'] }),
  );
  return readCase('fixture', name, dir);
}

// The second step spins forever on a synchronous loop, which only a killed thread can stop.
const HANGS = writeCase(
  'hangs',
  `export function Probe(props) {
  while (props.hang) {}
  return <p>{props.n}</p>;
}
`,
);
const FINE = writeCase(
  'fine',
  `export function Probe(props) {
  return <p>{props.n}</p>;
}
`,
);

describe('cell timeout', () => {
  it('reports a hung cell as a timeout difference and still runs the next case', async () => {
    const started = performance.now();
    const results = await collect({
      sets: [],
      extraCases: [HANGS, FINE],
      compilers: ['plain', 'forgetti-0.8'],
      targets: ['react'],
      timeoutMs: 700,
    });
    const elapsed = performance.now() - started;
    const [hung, fine] = results;
    if (hung === undefined || fine === undefined) {
      throw new Error('Both cases should have a result');
    }

    // Every cell of the hung case timed out and reports one difference named `timeout`.
    const plain = getCell(hung, 'plain', 'react');
    const old = getCell(hung, 'forgetti-0.8', 'react');
    expect(plain?.timedOut).toBe(true);
    expect(old?.timedOut).toBe(true);
    if (plain === undefined || old === undefined) {
      throw new Error('Missing cells');
    }
    expect(findDifferences(old, plain)).toEqual(['timeout']);

    // The case after the hang runs on a fresh worker and matches.
    const finePlain = getCell(fine, 'plain', 'react');
    const fineOld = getCell(fine, 'forgetti-0.8', 'react');
    expect(finePlain?.failure).toBeUndefined();
    expect(fineOld?.failure).toBeUndefined();
    expect(fineOld?.steps.length).toBe(2);

    // Two timeouts at 0.7 s each, plus worker starts. A hang without a limit never gets here.
    expect(elapsed).toBeLessThan(30_000);
  }, 60_000);
});
