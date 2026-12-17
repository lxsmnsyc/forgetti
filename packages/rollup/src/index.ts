import type { CompileOptions } from 'forgetti';
import { compile } from 'forgetti';
import type { Plugin, TransformResult } from 'rollup';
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
  return {
    name: 'forgetti',
    transform(code, id): TransformResult {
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
}
