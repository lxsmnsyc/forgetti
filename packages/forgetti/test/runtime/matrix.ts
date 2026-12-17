import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runScenario } from './scenarios';
import type { Adapter, Result, ScenarioName, Variant } from './scenarios';

// The matrix runs from several test files, so vitest runs the rows in parallel. Every file has its
// own module state, which `scenarios.ts` needs for its shared `log`.

// Each run waits out React's Suspense throttle, and every scenario runs four times.
const TIMEOUT = 60_000;

const MATCHING: Variant[] = ['valueFirst', 'memo', 'branch'];

export const REACT_SCENARIOS: ScenarioName[] = [
  'simple',
  'interrupt',
  'mount',
  'throw',
  'later',
  'transition',
];

// Preact cannot interrupt a render. Its Suspense handles a thrown promise, so `update` applies.
export const PREACT_SCENARIOS: ScenarioName[] = [
  'simple',
  'mount',
  'update',
  'throw',
  'later',
  'transition',
];

// React warns about discarded renders and the thrown errors on purpose.
export function silenceRenderErrors(): void {
  beforeAll(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });
}

/** The uncompiled run must reach the state each scenario is about, or a match proves nothing. */
function expectReached(scenario: ScenarioName, plain: Result): void {
  const html = plain.snaps.join('\n');
  if (scenario === 'mount') {
    expect(plain.snaps[0]).toContain('<b>FB</b>');
    expect(plain.snaps[1]).toContain('<p>A5|5q|D5q</p>');
  } else if (scenario === 'update') {
    expect(html).toContain('<b>FB</b>');
    expect(plain.snaps.find((snap) => snap.startsWith('r resolved'))).toContain('<p>A6|6x|D6x</p>');
  } else if (scenario === 'interrupt') {
    expect(plain.log).toContain('-- urgent');
    expect(plain.snaps.at(-1)).toContain('<p>A3|3y|D3y</p>');
  } else if (scenario === 'throw') {
    expect(html).toContain('ERR:bad f1');
    expect(plain.snaps.at(-1)).toContain('<p>A1|1x|D1x</p>');
  } else if (scenario === 'later') {
    expect(plain.snaps.at(-1)).toContain('ERR:later');
  } else if (scenario === 'transition') {
    expect(plain.snaps.at(-1)).toContain('ERR:bad f1');
  } else {
    expect(plain.snaps.at(-1)).toContain('<p>A2|2z|D2z</p>');
  }
}

export function describeMatrix(adapter: Adapter, scenarios: ScenarioName[], strict: boolean): void {
  silenceRenderErrors();
  describe(adapter.name, () => {
    for (const scenario of scenarios) {
      it(
        `${scenario}${strict ? ' in StrictMode' : ''} matches uncompiled output`,
        async () => {
          const plain = await runScenario(adapter, 'plain', scenario, strict);
          expectReached(scenario, plain);
          for (const variant of MATCHING) {
            const result = await runScenario(adapter, variant, scenario, strict);
            expect(result.snaps, `${variant} html`).toEqual(plain.snaps);
            expect(result.log, `${variant} log`).toEqual(plain.log);
          }
        },
        TIMEOUT,
      );
    }
  });
}
