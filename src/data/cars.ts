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
  /** Official page, linked from the test-drive dialog. */
  page: string;
}

export const cars: Record<CarId, Car> = {
  es90: { id: 'es90', name: 'ES90', body: 'sedan', size: { length: 5.0, width: 1.942, height: 1.547 }, axles: [-1.6, 1.5], eye: [0.56, 1.22, -0.24], page: 'https://www.volvocars.vn/es90' },
  ex90: { id: 'ex90', name: 'EX90', body: 'suv', size: { length: 5.037, width: 1.964, height: 1.747 }, axles: [-1.592, 1.393], eye: [0.58, 1.35, -0.24], page: 'https://www.volvocars.com/en-vn/cars/ex90-electric/' },
};
export const carIds = Object.keys(cars) as CarId[];
