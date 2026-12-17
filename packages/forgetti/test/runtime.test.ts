import { describe, expect, it } from 'vitest';
import { reactAdapter } from './runtime/adapters';
import { silenceRenderErrors } from './runtime/matrix';
import { runScenario } from './runtime/scenarios';

// Contract tests for `runtime-api`: proof T1 on React 19.3 and Preact 11.2.
// The matrix of scenarios runs from `test/runtime/{react,react-strict,react-update,
// react-strict-update,preact}.test.ts`, split so that vitest runs the rows in parallel.

silenceRenderErrors();

describe('write order', () => {
  // Proof T1: with inputs written first, a throw leaves matching inputs next to a stale value.
  // React retries the render at once, so the retry is a hit and renders the stale value.
  for (const scenario of ['throw', 'transition'] as const) {
    it(`inputs first differs from uncompiled output on React (${scenario})`, async () => {
      const plain = await runScenario(reactAdapter, 'plain', scenario, false);
      const broken = await runScenario(reactAdapter, 'inputsFirst', scenario, false);
      expect(broken.log).not.toEqual(plain.log);
      // The retry hits on the stored inputs and renders the value of the earlier props.
      expect(broken.log).toContain('body 1bad -> A1,1x,D1x');
    });
  }
});
