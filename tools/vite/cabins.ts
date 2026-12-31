import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import type { Plugin } from 'vite';
import type { Car } from '../../src/data/cars';
import type { Upholstery } from '../../src/data/upholsteries';

/**
 * The pictures in the interior picker are photographs of the 3D cabins, kept in src/data/cabins/.
 * `drawn-from.json` says what each car looked like then. Once its cabin or the finishes change, the
 * page takes the pictures itself again, and in development they are saved here for the next visitors.
 */
export function cabinPictures(folder: string, models: string, cars: Car[], upholsteries: Upholstery[]) {
  const note = `${folder}/drawn-from.json`;
  const signature = (car: Car) => createHash('sha256').update(readFileSync(`${models}/${car.id}-interior.glb`)).update(JSON.stringify([car, upholsteries])).digest('hex').slice(0, 12);
  const file = (car: string, finish: string) => `${folder}/${car}-${finish}.webp`;
  const read = (): Record<string, string> => (existsSync(note) ? JSON.parse(readFileSync(note, 'utf8')) : {});

  const drawnFrom = read();
  /** The cars whose pictures still match. */
  const current = cars.filter((car) => drawnFrom[car.id] === signature(car) && upholsteries.every((u) => existsSync(file(car.id, u.id)))).map((car) => car.id);

  const save: Plugin = {
    name: 'save-cabin-pictures',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/save-cabin', async (request, response) => {
        const car = cars.find(({ id }) => request.url === `/${id}`);
        try {
          if (!car || request.method !== 'POST' || request.headers['sec-fetch-site'] !== 'same-origin') throw new Error('Not a cabin of this site');
          const form = await new Response(Readable.toWeb(request) as ReadableStream, { headers: { 'content-type': request.headers['content-type']! } }).formData();
          const pictures = upholsteries.map((u) => form.get(u.id));
          if (!pictures.every((p) => p instanceof File && p.type === 'image/webp')) throw new Error('This browser cannot write WebP');
          const data = await Promise.all(pictures.map((p) => (p as File).arrayBuffer()));
          upholsteries.forEach((u, i) => writeFileSync(file(car.id, u.id), Buffer.from(data[i]!)));
          writeFileSync(note, `${JSON.stringify({ ...read(), [car.id]: signature(car) }, null, 2)}\n`);
          response.statusCode = 204;
          server.config.logger.info(`Saved new pictures of the ${car.name} cabin`, { timestamp: true });
          response.end(() => void server.restart()); // which reads the note again
        } catch (error) {
          response.statusCode = 400;
          response.end(String(error));
        }
      });
    },
  };
  return { current, save };
}
