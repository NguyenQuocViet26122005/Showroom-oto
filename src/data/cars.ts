export type CarId = 'es90' | 'ex90';

export interface Car {
  id: CarId;
  name: string;
  body: 'sedan' | 'suv';
  /** Used for the turntable framing and the contact shadow, in metres. */
  size: { length: number; width: number; height: number };
  axles: [number, number];
  /** Where the visitor sits in the interior view: x runs nose to tail, y is up. */
  eye: [number, number, number];
  /** Roof lining and pillars: the saloon has them in light grey, the SUV in charcoal. */
  lining: string;
  /** Official page, linked from the test-drive dialog. */
  page: string;
}

export const cars: Record<CarId, Car> = {
  es90: { id: 'es90', name: 'ES90', body: 'sedan', size: { length: 5.0, width: 1.942, height: 1.547 }, axles: [-1.6, 1.5], eye: [0.59, 1.205, -0.055], lining: '#b9b8b4', page: 'https://www.volvocars.vn/es90' },
  ex90: { id: 'ex90', name: 'EX90', body: 'suv', size: { length: 5.037, width: 1.964, height: 1.747 }, axles: [-1.592, 1.393], eye: [0.6, 1.34, -0.055], lining: '#5c5b59', page: 'https://www.volvocars.com/en-vn/cars/ex90-electric/' },
};
export const carIds = Object.keys(cars) as CarId[];
