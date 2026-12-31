import { describe, expect, it } from 'vitest';
import { defaultConfiguration, fromHash, readSaved, sanitise, save, toHash } from './configuration';
import { paints } from './paints';
import { upholsteries } from './upholsteries';

const memory = (initial?: string) => {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_: string, v: string) => { value = v; } };
};

describe('share link', () => {
  it('survives a round trip for every choice, custom colour included', () => {
    for (const paint of [...paints.map((p) => p.id), '#12ab9f'])
      for (const { id: upholstery } of upholsteries) {
        const c = { car: 'ex90', paint, upholstery } as const;
        expect(toHash(c)).toMatch(/^[a-z0-9-]+$/);
        expect(fromHash(`#${toHash(c)}`)).toEqual(c);
      }
  });
  it('is ignored when it holds no configuration', () => {
    for (const hash of ['', '#', '#comments', '#constructor-dawn']) expect(fromHash(hash)).toBeNull();
  });
  it('fills missing and unknown parts with defaults', () => {
    expect(fromHash('#ex90')).toEqual({ ...defaultConfiguration, car: 'ex90' });
    expect(fromHash('#ex90-tartan')).toEqual({ ...defaultConfiguration, car: 'ex90' });
    expect(fromHash('#ex90-denim-blue')).toEqual({ ...defaultConfiguration, car: 'ex90', paint: 'denim-blue' });
  });
});

describe('sanitise', () => {
  it('rejects inherited names, markup and wrong types', () => {
    expect(sanitise({ car: 'constructor', paint: '#12345"><script>', upholstery: 3 })).toEqual(defaultConfiguration);
  });
});

describe('saved configuration', () => {
  it('comes back as it was saved', () => {
    const box = memory();
    const c = { ...defaultConfiguration, paint: 'denim-blue' };
    expect(save(box, c)).toBe(true);
    expect(readSaved(box)).toEqual(c);
  });
  it('treats damaged storage as nothing saved', () => {
    expect(readSaved(memory('{oops'))).toBeNull();
    expect(readSaved(memory('null'))).toBeNull();
  });
  it('reports when the browser refuses to store', () => {
    expect(save({ setItem: () => { throw new Error('quota'); } }, defaultConfiguration)).toBe(false);
  });
});
