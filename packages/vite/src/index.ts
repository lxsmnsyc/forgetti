import type { CompileOptions } from 'forgetti';
import { compile } from 'forgetti';
import type { Plugin } from 'vite';
import type { FilterPattern } from '@rollup/pluginutils';
import { createFilter } from '@rollup/pluginutils';

export interface ForgettiPluginFilter {
  include?: FilterPattern;
  exclude?: FilterPattern;
}

export interface ForgettiPluginOptions {
  preset: CompileOptions['preset'];
  filter?: ForgettiPluginFilter;
}

// From: https://github.com/bluwy/whyframe/blob/master/packages/jsx/src/index.js#L27-L37
function repushPlugin(plugins: Plugin[], plugin: Plugin, pluginNames: string[]): void {
  const namesSet = new Set(pluginNames);

  let baseIndex = -1;
  let targetIndex = -1;
  for (let i = 0, len = plugins.length; i < len; i += 1) {
    const current = plugins[i];
    if (namesSet.has(current.name) && baseIndex === -1) {
      baseIndex = i;
    }
    if (current.name === plugin.name) {
      targetIndex = i;
    }
  }
  if (baseIndex !== -1 && targetIndex !== -1 && baseIndex < targetIndex) {
    plugins.splice(targetIndex, 1);
    plugins.splice(baseIndex, 0, plugin);
  }
}

const DEFAULT_INCLUDE = 'src/**/*.{jsx,tsx,ts,js,mjs,cjs}';
const DEFAULT_EXCLUDE = 'node_modules/**/*.{jsx,tsx,ts,js,mjs,cjs}';

export default function forgettiPlugin(
  options: ForgettiPluginOptions = { preset: 'react' },
): Plugin {
  const filter = createFilter(
    options.filter?.include ?? DEFAULT_INCLUDE,
    options.filter?.exclude ?? DEFAULT_EXCLUDE,
  );
  const { preset } = options;
  const plugin: Plugin = {
    name: 'forgetti',
    enforce: 'pre',
    configResolved(config) {
      // run our plugin before the following plugins:
      // Vite lets a plugin reorder the resolved list. It is typed readonly only to stop accidents.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      repushPlugin(config.plugins as Plugin[], plugin, [
        // https://github.com/withastro/astro/blob/main/packages/astro/src/vite-plugin-jsx/index.ts#L173
        'astro:jsx',
        // https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react
        'vite:react-babel',
        'vite:react-jsx',
        // https://github.com/preactjs/preset-vite/blob/main/src/index.ts
        'vite:preact-jsx',
      ]);
    },
    transform(code, id) {
      // The query goes first: the filter globs and the compiler's parser language both
      // read the file extension.
      const [filename] = id.split('?');
      if (!filter(filename)) {
        return undefined;
      }

      const result = compile(code, { preset, filename, sourceMap: true });

      // A module with nothing to cache comes back unchanged and with no map.
      if (!result.map) {
        return undefined;
      }
      return { code: result.code, map: result.map };
    },
  };

  return plugin;
}
