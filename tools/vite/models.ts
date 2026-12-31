import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

export interface ModelFile { url: string; bytes: number }
type Packed = ModelFile & { data: Buffer | string };

/**
 * The car files as each kind of build ships them:
 * - `raw` for development: the .glb files as they are.
 * - `binary` for the site: compressed, since hosts do not compress .glb themselves, and named after
 *   the content, so browsers may keep them for good.
 * - `text` for hosts that give visitors no binary files: the compressed bytes as base64 in JSON.
 */
export function packModels(folder: string, format: 'raw' | 'binary' | 'text'): Record<string, Packed> {
  return Object.fromEntries(readdirSync(folder).filter((f) => f.endsWith('.glb')).map((f) => {
    const name = f.slice(0, -4), glb = readFileSync(`${folder}/${f}`);
    if (format === 'raw') return [name, { url: `models/${f}`, bytes: glb.length, data: glb }];
    const zipped = gzipSync(glb, { level: 9 });
    if (format === 'text') {
      const data = JSON.stringify(zipped.toString('base64'));
      return [name, { url: `models/${name}.json`, bytes: data.length, data }];
    }
    const version = createHash('sha256').update(glb).digest('hex').slice(0, 8);
    return [name, { url: `models/${name}.${version}.bin`, bytes: zipped.length, data: zipped }];
  }));
}

/** Puts the packed files in the build in place of the .glb files copied from public/. */
export function shipModels(outDir: string, models: Record<string, Packed>): Plugin {
  return {
    name: 'ship-models',
    apply: 'build',
    closeBundle() {
      for (const [name, { url, data }] of Object.entries(models)) {
        writeFileSync(`${outDir}/${url}`, data);
        rmSync(`${outDir}/models/${name}.glb`);
      }
    },
  };
}

/**
 * Starts the download of the first car together with the scripts instead of after them.
 * It picks the car the way src/app/store.ts does: the link, then the saved choice, then the default.
 */
export function preloadFirstCar(models: Record<string, ModelFile>, cars: string[], fallback: string): Plugin {
  const urls = Object.fromEntries(cars.map((id) => [id, models[id]!.url]));
  const script = `<script>
      (() => {
        const urls = ${JSON.stringify(urls)};
        let saved;
        try { saved = JSON.parse(localStorage.getItem('showroom.configuration')).car; } catch {}
        const linked = location.hash.slice(1).toLowerCase().split('-')[0];
        const link = document.createElement('link');
        Object.assign(link, { rel: 'preload', as: 'fetch', crossOrigin: 'anonymous', href: urls[linked] || urls[saved] || urls.${fallback} });
        document.head.append(link);
      })();
    </script>`;
  return {
    name: 'preload-first-car',
    apply: 'build',
    // Ahead of the stylesheet: an inline script after one waits for it
    transformIndexHtml: { order: 'post', handler: (html) => html.replace('</title>', () => `</title>\n    ${script}`) },
  };
}
