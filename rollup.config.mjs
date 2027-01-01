import { readdirSync, readFileSync } from 'node:fs';
import typescript from '@rollup/plugin-typescript';
import resolve from '@rollup/plugin-node-resolve';

const GARU = 'node_modules/garu-ko';
const KUROMOJI = 'node_modules/@patdx/kuromoji';

/** Put the Korean analyzer's engine and model next to the bundle, with the licenses they require. */
function copyKoreanAnalyzer() {
  const files = {
    'garu_wasm_bg.wasm': 'pkg/garu_wasm_bg.wasm',
    'base.gmdl': 'models/base.gmdl',
    'garu-ko-licenses/LICENSE': 'LICENSE',
    'garu-ko-licenses/NOTICE': 'NOTICE',
    'garu-ko-licenses/models/NOTICE.md': 'models/NOTICE.md',
    'garu-ko-licenses/models/bulk-provenance.json': 'models/bulk-provenance.json',
  };
  for (const name of readdirSync(`${GARU}/models/licenses`)) {
    files[`garu-ko-licenses/models/licenses/${name}`] = `models/licenses/${name}`;
  }
  return {
    name: 'copy-korean-analyzer',
    // By default this would use `document`, which service workers don't have
    resolveImportMeta: (property) => (property === 'url' ? 'self.location.href' : null),
    generateBundle() {
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(`${GARU}/${source}`) });
      }
    },
  };
}

/** Put the Japanese analyzer's license next to the bundle. The popup downloads its dictionary. */
function copyJapaneseLicense() {
  return {
    name: 'copy-japanese-license',
    generateBundle() {
      const source = readFileSync(`${KUROMOJI}/LICENSE-2.0.txt`);
      this.emitFile({ type: 'asset', fileName: 'kuromoji-license/LICENSE-2.0.txt', source });
    },
  };
}

export default [
  // Content script bundle
  {
    input: 'src/content/main.ts',
    output: {
      file: 'dist/content.bundle.js',
      format: 'iife',
      sourcemap: true,
    },
    plugins: [
      resolve(),
      typescript({
        tsconfig: './tsconfig.json',
      }),
    ],
  },
  // Popup script bundle
  {
    input: 'src/popup/popup.ts',
    output: {
      file: 'dist/popup.bundle.js',
      format: 'iife',
      sourcemap: true,
    },
    plugins: [
      resolve(),
      typescript({
        tsconfig: './tsconfig.json',
      }),
    ],
  },
  // Background service worker bundle
  {
    input: 'src/background/main.ts',
    output: {
      file: 'dist/background.bundle.js',
      format: 'iife',
      sourcemap: true,
      // The Korean analyzer imports its engine on demand, which service workers can't do
      inlineDynamicImports: true,
    },
    plugins: [
      copyKoreanAnalyzer(),
      copyJapaneseLicense(),
      resolve(),
      typescript({
        tsconfig: './tsconfig.json',
      }),
    ],
  },
];

// Note: The data/*.js files (cefr-words.js, etc.) are loaded separately via manifest.json
// before the content script bundle. The TypeScript code imports placeholder types
// but the actual data comes from the existing JS files at runtime.
