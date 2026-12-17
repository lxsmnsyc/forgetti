import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'oxfmt';
import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import * as forgetti from '../../src';
import type { CompileResult } from '../../src';

// Every page the `docs` node owns, relative to the repo root.
const PAGES = [
  'README.md',
  'packages/forgetti/README.md',
  'packages/vite/README.md',
  'packages/rollup/README.md',
  'docs/configuration.md',
  'docs/optimizations.md',
];

// A path, not a URL: the happy-dom environment replaces `URL`, and `readFileSync` rejects its URLs.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

// Code blocks in these languages are checked. Shell and JSON blocks are not code a reader runs.
const CODE_LANGUAGES = new Set(['js', 'jsx', 'ts', 'tsx']);

// A marker is an HTML comment on the last non-blank line before a fence, such as
// `<!-- forgetti: react -->`.
// `react` and `preact` mark an input, compiled with that preset. `output` and `diagnostics`
// mark the expected `code` and `diagnostics` of the input before them.
const MARKERS = ['react', 'preact', 'output', 'diagnostics'] as const;
type Marker = (typeof MARKERS)[number];

interface Block {
  page: string;
  line: number;
  language: string;
  marker: Marker | undefined;
  code: string;
}

function readBlocks(page: string): Block[] {
  const lines = readFileSync(resolve(ROOT, page), 'utf8').split('\n');
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const fence = /^```(\w*)\s*$/.exec(lines[index]);
    if (!fence) {
      index++;
      continue;
    }

    // The marker, when present, is the last non-blank line before the opening fence.
    let before = index - 1;
    while (before >= 0 && lines[before].trim() === '') {
      before--;
    }
    const previous = before >= 0 ? lines[before] : '';
    const marker = /^<!-- forgetti: (react|preact|output|diagnostics) -->$/.exec(previous);

    // Collect the body up to the closing fence.
    const start = index;
    const body: string[] = [];
    index++;
    while (index < lines.length && lines[index] !== '```') {
      body.push(lines[index]);
      index++;
    }
    index++;

    blocks.push({
      page,
      line: start + 1,
      language: fence[1],
      marker: MARKERS.find((name) => name === marker?.[1]),
      code: `${body.join('\n')}\n`,
    });
  }
  return blocks;
}

async function formatCode(language: string, code: string): Promise<string> {
  const result = await format(`example.${language}`, code, { singleQuote: true });
  expect(result.errors).toEqual([]);
  return result.code;
}

function compileBlock(block: Block): CompileResult {
  return forgetti.compile(block.code, {
    preset: block.marker === 'preact' ? 'preact' : 'react',
    filename: `example.${block.language}`,
  });
}

const blocks: Block[] = [];
for (const page of PAGES) {
  blocks.push(...readBlocks(page));
}

describe('docs examples', () => {
  it('finds compiled examples on the compiler pages', () => {
    const inputs = blocks.filter((block) => block.marker === 'react' || block.marker === 'preact');
    expect(inputs.length).toBeGreaterThan(10);
  });

  let input: Block | undefined;

  for (const block of blocks) {
    const name = `${block.page}:${block.line}`;

    if (block.marker === 'react' || block.marker === 'preact') {
      // An input is compiled by the output and diagnostics blocks that follow it.
      const current = block;
      input = current;
      it(`${name} compiles`, () => {
        expect(compileBlock(current).units.length).toBeGreaterThan(0);
      });
      continue;
    }

    if (block.marker === 'output' || block.marker === 'diagnostics') {
      const source = input;
      const current = block;
      it(`${name} matches the ${current.marker} of its input`, async () => {
        if (source?.page !== current.page) {
          throw new Error('an output needs an input before it on the same page');
        }
        const compiled = compileBlock(source);
        if (current.marker === 'output') {
          expect(await formatCode(current.language, compiled.code)).toBe(
            await formatCode(current.language, current.code),
          );
        } else {
          expect(compiled.diagnostics).toEqual(JSON.parse(current.code));
        }
      });
      continue;
    }

    if (!CODE_LANGUAGES.has(block.language)) {
      continue;
    }

    // Any other code block must parse, and its imports from forgetti must exist.
    const current = block;
    it(`${name} parses and imports only forgetti exports`, () => {
      const parsed = parseSync(`example.${current.language}`, current.code);
      expect(parsed.errors).toEqual([]);

      for (const entry of parsed.module.staticImports) {
        if (entry.moduleRequest.value !== 'forgetti') {
          continue;
        }
        for (const specifier of entry.entries) {
          const imported = specifier.importName.name;
          if (imported && !specifier.isType) {
            expect(Object.keys(forgetti)).toContain(imported);
          }
        }
      }
    });
  }
});
