import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { cars } from './src/data/cars';
import { upholsteries } from './src/data/upholsteries';
import { cabinPictures } from './tools/vite/cabins';
import { packModels, preloadFirstCar, shipModels } from './tools/vite/models';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ command, mode }) => {
  const claude = mode === 'claude', outDir = claude ? 'dist-claude' : 'dist';
  const models = packModels(here('./public/models'), command === 'serve' ? 'raw' : claude ? 'text' : 'binary');
  const cabins = cabinPictures(here('./src/data/cabins'), here('./public/models'), Object.values(cars), upholsteries);
  return {
    // Relative base: the build also works from a sub-folder such as GitHub Pages.
    base: './',
    plugins: [react(), cabins.save, shipModels(here(outDir), models), !claude && preloadFirstCar(models, ['es90', 'ex90'], 'es90')],
    resolve: { alias: { '@': here('./src') } },
    define: {
      __MODELS__: JSON.stringify(Object.fromEntries(Object.entries(models).map(([name, { url, bytes }]) => [name, { url, bytes }]))),
      __CABINS__: JSON.stringify(cabins.current),
    },
    build: {
      outDir,
      // Visitors on claude.ai are given no binary files
      assetsInlineLimit: (file) => (claude && file.endsWith('.webp')) || undefined,
      chunkSizeWarningLimit: 800,
      rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three/ }] } } },
    },
    test: { include: ['src/**/*.test.ts'] },
  };
});
