import { cars, type CarId } from './cars';
import { DEFAULT_PAINT, isCustomPaint, paints } from './paints';
import { DEFAULT_UPHOLSTERY, upholsteries } from './upholsteries';

/** Everything a visitor can choose. Small enough to live in a link. */
export interface Configuration { car: CarId; paint: string; upholstery: string }

export const defaultConfiguration: Configuration = { car: 'es90', paint: DEFAULT_PAINT, upholstery: DEFAULT_UPHOLSTERY };

/** Keeps the valid parts of an untrusted value and fills the rest with defaults. */
export function sanitise(raw: Partial<Record<keyof Configuration, unknown>>): Configuration {
  const { car, paint, upholstery } = raw;
  return {
    car: typeof car === 'string' && Object.hasOwn(cars, car) ? (car as CarId) : defaultConfiguration.car,
    paint: typeof paint === 'string' && (isCustomPaint(paint) || paints.some((p) => p.id === paint)) ? paint.toLowerCase() : defaultConfiguration.paint,
    upholstery: typeof upholstery === 'string' && upholsteries.some((u) => u.id === upholstery) ? upholstery : defaultConfiguration.upholstery,
  };
}

/**
 * The configuration as a page fragment: `es90-mulberry-red-charcoal`, or `ex90-12ab9f-dawn`
 * for a colour of the visitor's own. A fragment survives hosts that drop the query string.
 */
export const toHash = ({ car, paint, upholstery }: Configuration) => [car, paint.replace('#', ''), upholstery].join('-');

/** Returns null when the fragment does not start with one of the cars. */
export function fromHash(hash: string): Configuration | null {
  const [car = '', ...rest] = hash.replace(/^#/, '').toLowerCase().split('-');
  if (!Object.hasOwn(cars, car)) return null;
  const upholstery = upholsteries.some((u) => u.id === rest.at(-1)) ? rest.pop() : undefined;
  const paint = rest.join('-');
  return sanitise({ car, paint: isCustomPaint(`#${paint}`) ? `#${paint}` : paint, upholstery });
}

const STORAGE = 'showroom.configuration';

export function readSaved(storage: Pick<Storage, 'getItem'>): Configuration | null {
  try {
    const raw: unknown = JSON.parse(storage.getItem(STORAGE) ?? 'null');
    return raw && typeof raw === 'object' ? sanitise(raw) : null;
  } catch {
    return null;
  }
}

/** Returns false when the browser refuses storage, for example in some private windows. */
export function save(storage: Pick<Storage, 'setItem'>, c: Configuration): boolean {
  try {
    storage.setItem(STORAGE, JSON.stringify(c));
    return true;
  } catch {
    return false;
  }
}
