import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { download, unpack } from './model-file';

let close = () => {};
afterEach(() => close());

async function serve(listener: RequestListener) {
  const server = createServer(listener).listen(0);
  await new Promise((ready) => server.once('listening', ready));
  close = () => { server.closeAllConnections(); server.close(); };
  return `http://localhost:${(server.address() as AddressInfo).port}/`;
}

describe('downloading a model', () => {
  it('starts over when the connection hangs halfway', async () => {
    let calls = 0;
    const url = await serve((_, reply) => { if (++calls === 1) reply.write('half'); else reply.end('the whole file'); });
    const seen: number[] = [];
    expect(await (await download(url, (n) => seen.push(n), 150)).text()).toBe('the whole file');
    expect(calls).toBe(2);
    expect(seen).toEqual([4, 14]);
  });
  it('waits for a slow connection that keeps delivering', async () => {
    let calls = 0;
    const url = await serve((_, reply) => {
      calls++;
      let left = 5;
      const timer = setInterval(() => { reply.write('x'); if (!--left) { clearInterval(timer); reply.end(); } }, 90);
    });
    expect((await download(url, () => {}, 300)).size).toBe(5);
    expect(calls).toBe(1);
  });
  it('gives up at once on a missing file, and after three hung tries', async () => {
    let calls = 0;
    const missing = await serve((_, reply) => { calls++; reply.writeHead(404).end(); });
    await expect(download(missing, () => {}, 150)).rejects.toThrow('404');
    expect(calls).toBe(1);
    close();
    calls = 0;
    const hanging = await serve(() => { calls++; });
    await expect(download(hanging, () => {}, 100)).rejects.toThrow();
    expect(calls).toBe(3);
  });
});

describe('unpacking a model', () => {
  it('gives the same bytes for a compressed and a plain file', async () => {
    const glb = new TextEncoder().encode('glTF and the rest of the car');
    for (const file of [new Blob([glb]), new Blob([new Uint8Array(gzipSync(glb))])]) expect(new Uint8Array(await unpack(file))).toEqual(glb);
  });
});
