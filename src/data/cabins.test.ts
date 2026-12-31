import { expect, it } from 'vitest';
import { cabinPictures } from './cabins';
import { carIds } from './cars';
import { upholsteries } from './upholsteries';

it('has up-to-date pictures of every cabin (if not: run `npm run dev` and look at both cars)', () => {
  expect(Object.keys(cabinPictures)).toEqual(carIds);
  for (const id of carIds) for (const u of upholsteries) expect(cabinPictures[id]![u.id]).toContain(`${id}-${u.id}`);
});
