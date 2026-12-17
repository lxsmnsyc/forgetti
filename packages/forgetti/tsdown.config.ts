import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { index: 'src/index.ts', runtime: 'runtime/index.ts' },
  format: ['esm', 'cjs'],
  platform: 'neutral',
  target: 'es2018',
  sourcemap: true,
  fixedExtension: false,
  cjsDefault: false,
  dts: true,
});
