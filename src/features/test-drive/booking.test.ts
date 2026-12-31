import { expect, it } from 'vitest';
import { tomorrow, validate } from './booking';

const good = { name: 'An Nguyen', email: 'an@example.com', city: 0, date: '2027-01-05' };

it('finds tomorrow across month and year ends', () => {
  expect(tomorrow(new Date(2026, 11, 31, 23, 59))).toBe('2027-01-01');
  expect(tomorrow(new Date(2028, 1, 28))).toBe('2028-02-29');
});

it('accepts a complete booking', () => {
  expect(validate(good, '2027-01-01')).toEqual({});
  expect(validate({ ...good, date: '2027-01-01' }, '2027-01-01')).toEqual({});
});

it('names every field that needs attention', () => {
  expect(validate({ name: '  ', email: 'an@example', city: 0, date: '2026-12-31' }, '2027-01-01')).toEqual({ name: true, email: true, date: true });
  expect(validate({ ...good, date: '' }, '2027-01-01')).toEqual({ date: true });
});
