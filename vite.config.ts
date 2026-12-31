import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const modelNames = readdirSync(here('./public/models')).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));

/** For hosts that only serve text: swaps every built .glb for the same bytes in a JSON file. */
function modelsAsJson(folder: string): Plugin {
  return {
    name: 'models-as-json',
    apply: 'build',
    closeBundle() {
      for (const name of modelNames) {
        const file = `${folder}/models/${name}`;
        writeFileSync(`${file}.json`, JSON.stringify(readFileSync(`${file}.glb`, 'base64')));
        rmSync(`${file}.glb`);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const claude = mode === 'claude', outDir = claude ? 'dist-claude' : 'dist';
  return {
    // Relative base: the build also works from a sub-folder such as GitHub Pages.
    base: './',
    plugins: [react(), claude && modelsAsJson(here(outDir))],
    resolve: { alias: { '@': here('./src') } },
    define: { __MODEL_BYTES__: JSON.stringify(Object.fromEntries(modelNames.map((n) => [n, statSync(here(`./public/models/${n}.glb`)).size]))) },
    build: {
      outDir,
      chunkSizeWarningLimit: 800,
      rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three/ }] } } },
    },
    test: { include: ['src/**/*.test.ts'] },
  };
});
