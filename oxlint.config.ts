import config from '@lxsmnsyc/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [config],
  ignorePatterns: [
    'dist/**',
    'benchmarks/**',
    // Roadmaps, debates and their evidence are not build inputs, and CI skips docs-only changes.
    'docs/**',
    // Agent worktrees under .claude/ hold other branches' work in progress.
    '.claude/**',
    // Scratch files for trying the compiler by hand (`pnpm optimize`).
    'packages/forgetti/example.js',
    'packages/forgetti/input.js',
    'packages/forgetti/output.js',
  ],
});
