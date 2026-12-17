import { describe, expect, it } from 'vitest';
import { checkEligibility } from '../../src/eligibility';
import type { Eligibility } from '../../src/ir';
import { PRESETS, parseAndScope } from '../../src/parse';

function check(code: string): Eligibility[] {
  const result = parseAndScope(code, { filename: 'input.jsx', preset: 'react' });
  return checkEligibility(result, PRESETS.react);
}

function expectBail(code: string, reason: string): void {
  const [result] = check(code);
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.reason).toBe(reason);
  }
}

function expectOk(code: string): void {
  for (const result of check(code)) {
    expect(result).toMatchObject({ ok: true });
  }
}

describe('store made by a callee', () => {
  it('bails when a helper stores a prop into a local and a write follows', () => {
    expectBail(
      `export function A(p) { const o = {}; fill(o, p); o.x.n = 1; return <div />; }`,
      'mutates-props',
    );
  });
  it('allows a helper call on a local when no write goes below it', () => {
    expectOk(
      `export function A(p) { const o = {}; fill(o, p); o.x = 1; return <div>{o.x}</div>; }`,
    );
  });
  it('allows a helper that gets no watched argument', () => {
    expectOk(
      `export function A(p) { const o = {}; fill(o, 2); o.x.n = 1; return <div>{p.a}</div>; }`,
    );
  });
});

describe('alias of a local before a store', () => {
  it('bails when the store goes through an alias and the write through the original', () => {
    expectBail(
      `export function A(p) { const o = {}; const a = o; a.x = p.box; o.x.n = 1; return <div />; }`,
      'mutates-props',
    );
  });
  it('allows the same shape with a fresh value', () => {
    expectOk(
      `export function A(p) { const o = {}; const a = o; a.x = { n: 0 }; o.x.n = 1; return <div>{p.a}</div>; }`,
    );
  });
});

describe('store target that is not a name', () => {
  it('bails when a call result keeps a prop and a later call writes below it', () => {
    expectBail(
      `export function A(p) { getList().push(p.box); getList()[0].n = 1; return <div />; }`,
      'mutates-props',
    );
  });
  it('bails on a store through a logical assignment and a write below it', () => {
    expectBail(
      `export function A(p, g, k) { (g[k] ||= []).push(p.box); g[k][0].n = 1; return <div />; }`,
      'mutates-props',
    );
  });
  it('allows a store of a fresh value through a call result', () => {
    expectOk(`export function A(p) { getList().push({ n: 1 }); return <div>{p.a}</div>; }`);
  });
});

describe('clone then mutate', () => {
  it('allows a map that returns fresh literals, then a write to the clone', () => {
    expectOk(
      `export function A({ list, id }) { const n = list.map((i) => ({ ...i })); const it = n.find((i) => i.id === id); it.done = true; return <div>{n.length}</div>; }`,
    );
  });
  it('bails when the callback returns the element itself', () => {
    expectBail(
      `export function A({ list, id }) { const n = list.map((i) => i); const it = n.find((i) => i.id === id); it.done = true; return <div />; }`,
      'mutates-props',
    );
  });
});

describe('global through an alias', () => {
  it('bails on a binding initialized to a global object that is read', () => {
    expectBail(
      `export function A(a) { const g = globalThis; return <B f={() => a + g.__g} />; }`,
      'unsupported-syntax',
    );
    expectBail(
      `export function A(a) { const w = window; return <B f={() => a + w.__g} />; }`,
      'unsupported-syntax',
    );
  });
  it('allows the direct global read and an unused alias', () => {
    expectOk(`export function A(a) { return <B f={() => a + globalThis.__g} />; }`);
    expectOk(`export function A(a) { const g = globalThis; return <B f={a} />; }`);
    expectOk(`export function A(a) { const g = other; return <B f={() => a + g.__g} />; }`);
  });
});
