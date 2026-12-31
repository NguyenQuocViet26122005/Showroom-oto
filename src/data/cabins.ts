import type { CarId } from './cars';
import { upholsteries } from './upholsteries';

/** Written by vite.config.ts: the cars whose pictures still match their cabin. See tools/vite/cabins.ts. */
declare const __CABINS__: CarId[];

const files = import.meta.glob<string>('./cabins/*.webp', { eager: true, query: '?url', import: 'default' });

/** Pictures of the cabin by the id of the finish. A car without them has its picture taken by the page. */
export const cabinPictures: Partial<Record<CarId, Record<string, string>>> = Object.fromEntries(
  __CABINS__.map((id) => [id, Object.fromEntries(upholsteries.map((u) => [u.id, files[`./cabins/${id}-${u.id}.webp`]!]))]),
);
