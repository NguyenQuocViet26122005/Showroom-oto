import * as THREE from 'three';
import { draw, type Order, type Pattern } from './patterns';

const waiting = new Map<number, { order: Order; done: (pattern: Pattern) => void }>();
let worker: Worker | null = null, count = 0;

function close() {
  worker?.terminate();
  worker = null;
}

/** Works a pattern out beside the page, so that nothing on screen has to wait for it. */
function make(order: Order): Promise<Pattern> {
  if (import.meta.env.MODE === 'claude' || typeof Worker === 'undefined') return Promise.resolve(draw(order));
  return new Promise((done) => {
    const id = ++count;
    waiting.set(id, { order, done });
    if (!worker) {
      worker = new Worker(new URL('./patterns.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<{ id: number; pattern: Pattern }>) => {
        waiting.get(data.id)?.done(data.pattern);
        waiting.delete(data.id);
        if (!waiting.size) close();
      };
      // A browser that will not run it gets the same patterns, only less smoothly
      worker.onerror = () => {
        close();
        for (const job of waiting.values()) job.done(draw(job.order));
        waiting.clear();
      };
    }
    worker.postMessage({ id, order });
  });
}

/** A texture that is empty until `ready`. */
export function patterned(order: Order): { texture: THREE.DataTexture; ready: Promise<void> } {
  const texture = new THREE.DataTexture(null, 1, 1);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  const ready = make(order).then((pattern) => {
    texture.image = pattern;
    texture.needsUpdate = true;
  });
  return { texture, ready };
}
