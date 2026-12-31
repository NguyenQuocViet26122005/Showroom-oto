/** Written by vite.config.ts: servers that compress a file do not say how long it is. */
declare const __MODEL_BYTES__: Record<string, number>;

const asJson = import.meta.env.VITE_MODELS_AS === 'json';

/**
 * Downloads public/models/<name>. The `claude` build ships each model as base64 in a JSON
 * file, because that host does not give binary files to visitors of a public link.
 * `onProgress` stays just under 1: only a model that is ready to show counts as done.
 */
export async function fetchModel(name: string, onProgress: (ratio: number) => void): Promise<ArrayBuffer> {
  const response = await fetch(`models/${name}.${asJson ? 'json' : 'glb'}`);
  if (!response.ok || !response.body) throw new Error(`The model ${name} could not be loaded (${response.status})`);

  const total = (__MODEL_BYTES__[name] ?? Infinity) * (asJson ? 4 / 3 : 1);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  const reader = response.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    chunks.push(part.value);
    received += part.value.length;
    onProgress(Math.min(0.99, received / total));
  }
  const file = new Blob(chunks);
  return asJson ? fromBase64(JSON.parse(await file.text()) as string) : file.arrayBuffer();
}

function fromBase64(text: string): ArrayBuffer {
  const binary = atob(text), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
