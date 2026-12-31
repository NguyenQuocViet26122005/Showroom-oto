/** Written by vite.config.ts: the address and size of every car file. See tools/vite/models.ts. */
declare const __MODELS__: Record<string, { url: string; bytes: number }>;

const ATTEMPTS = 3;
/** A connection this quiet has hung. A slow one still delivers something every few seconds. */
const QUIET = 6000;

/**
 * Downloads one model and starts over when the connection hangs.
 * `onProgress` stays just under 1: only a model that is ready to show counts as done.
 */
export async function fetchModel(name: string, onProgress: (ratio: number) => void): Promise<ArrayBuffer> {
  const model = __MODELS__[name];
  if (!model) throw new Error(`There is no model called ${name}`);
  const file = await download(model.url, (received) => onProgress(Math.min(0.99, received / model.bytes)));
  return unpack(model.url.endsWith('.json') ? fromBase64(JSON.parse(await file.text()) as string) : file);
}

export async function download(url: string, onReceived: (bytes: number) => void, quiet = QUIET): Promise<Blob> {
  for (let attempt = 1; ; attempt++) {
    const hung = new AbortController();
    let timer = setTimeout(() => hung.abort(), quiet);
    try {
      const response = await fetch(url, { signal: hung.signal });
      if (!response.ok || !response.body) throw new Error(`${url} could not be loaded (${response.status})`);
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let received = 0;
      const reader = response.body.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        clearTimeout(timer);
        timer = setTimeout(() => hung.abort(), quiet);
        chunks.push(part.value);
        received += part.value.length;
        onReceived(received);
      }
      return new Blob(chunks);
    } catch (error) {
      // Only a hung connection is worth another try: a missing file stays missing
      if (!hung.signal.aborted || attempt === ATTEMPTS) throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The site ships gzip, development plain files; some servers also unpack gzip on the way. */
export async function unpack(file: Blob): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (a !== 0x1f || b !== 0x8b) return file.arrayBuffer();
  return new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

function fromBase64(text: string): Blob {
  const binary = atob(text), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes]);
}
