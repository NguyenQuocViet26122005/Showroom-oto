export interface Upholstery {
  id: string;
  name: string;
  swatch: [string, string];
  /** Tones for the cabin materials, keyed by the names in the GLB. */
  tones: { seat: string; stitch: string; dashTop: string; dashLower: string; door: string; decor: string; lining: string; carpet: string };
}

export const upholsteries: Upholstery[] = [
  {
    id: 'charcoal',
    name: 'Charcoal',
    swatch: ['#4a4c4d', '#26282a'],
    tones: { seat: '#2b2c2e', stitch: '#4d4e50', dashTop: '#1f2022', dashLower: '#161718', door: '#1c1d1f', decor: '#75695f', lining: '#a7a199', carpet: '#2b2b2c' },
  },
  {
    id: 'cardamom',
    name: 'Cardamom',
    swatch: ['#cbbdac', '#a8988a'],
    tones: { seat: '#a18e79', stitch: '#c5b5a2', dashTop: '#2a2826', dashLower: '#8c7a67', door: '#94826e', decor: '#6b5d50', lining: '#b8b0a5', carpet: '#4b4239' },
  },
  {
    id: 'dawn',
    name: 'Dawn',
    swatch: ['#ece7df', '#cfc8bd'],
    tones: { seat: '#cbc4b8', stitch: '#a49c90', dashTop: '#57534e', dashLower: '#b7afa2', door: '#c0b8ab', decor: '#94887b', lining: '#cdc7bd', carpet: '#5f5950' },
  },
];

export const DEFAULT_UPHOLSTERY = 'charcoal';
export const findUpholstery = (id: string): Upholstery => upholsteries.find((u) => u.id === id) ?? upholsteries[0]!;
