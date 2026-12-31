export interface Upholstery {
  id: string;
  name: string;
  swatch: [string, string];
  /** What the seats are covered in. */
  cover: 'leather' | 'wool';
  /** The seat belts. */
  webbing: string;
  /** Tones for the cabin materials, keyed by the names in the GLB. */
  tones: { seat: string; seatTop: string; stitch: string; dashTop: string; dashLower: string; door: string; decor: string; carpet: string };
}

export const upholsteries: Upholstery[] = [
  {
    id: 'charcoal',
    name: 'Charcoal',
    swatch: ['#4a4c4d', '#26282a'],
    cover: 'leather',
    webbing: '#5b5c5e',
    tones: { seat: '#454545', seatTop: '#4e4e4d', stitch: '#67686b', dashTop: '#3e3e3e', dashLower: '#3b3b3a', door: '#414140', decor: '#7a6a5d', carpet: '#4d4c4b' },
  },
  {
    id: 'cardamom',
    name: 'Cardamom',
    swatch: ['#cbbdac', '#a8988a'],
    cover: 'leather',
    webbing: '#6a625a',
    tones: { seat: '#a38f79', seatTop: '#b09c86', stitch: '#d3c4b1', dashTop: '#343230', dashLower: '#8c7a67', door: '#94826e', decor: '#6f6052', carpet: '#4b4239' },
  },
  {
    id: 'dawn',
    name: 'Dawn',
    swatch: ['#ece7df', '#cfc8bd'],
    cover: 'wool',
    webbing: '#b5b2ac',
    tones: { seat: '#c4c1bb', seatTop: '#e6e3dd', stitch: '#f0eeea', dashTop: '#3e3e3e', dashLower: '#3b3b3a', door: '#414140', decor: '#e4e0d8', carpet: '#4d4c4b' },
  },
];

export const DEFAULT_UPHOLSTERY = 'charcoal';
export const findUpholstery = (id: string): Upholstery => upholsteries.find((u) => u.id === id) ?? upholsteries[0]!;
