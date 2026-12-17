import { defineConfig } from 'vite';
import forgettiPlugin from 'vite-plugin-forgetti';

export default defineConfig({
  // Vite transforms JSX with the automatic runtime from `preact`.
  oxc: {
    jsx: {
      runtime: 'automatic',
      importSource: 'preact',
    },
  },
  plugins: [
    forgettiPlugin({
      preset: 'preact',
      filter: {
        include: 'src/**/*.{ts,js,tsx,jsx}',
        exclude: 'node_modules/**/*.{ts,js,tsx,jsx}',
      },
    }),
  ],
});
