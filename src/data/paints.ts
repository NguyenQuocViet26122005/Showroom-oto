export interface Paint {
  id: string;
  name: string;
  /** Base coat as rendered in 3D. */
  color: string;
  metalness: number;
  roughness: number;
  /** Swatch tones, light to shade, matched to how the paint reads in the studio. */
  swatch: [string, string];
}

/** The eight factory colours offered on both cars. The first five are the ones in the brief. */
export const paints: Paint[] = [
  { id: 'vapour-grey', name: 'Vapour Grey', color: '#8f9293', metalness: 0.35, roughness: 0.42, swatch: ['#c3c5c5', '#8c8f90'] },
  { id: 'mulberry-red', name: 'Mulberry Red', color: '#5a0d22', metalness: 0.5, roughness: 0.38, swatch: ['#7a2438', '#47101f'] },
  { id: 'crystal-white', name: 'Crystal White', color: '#e9e9e6', metalness: 0.05, roughness: 0.45, swatch: ['#ffffff', '#e4e4e1'] },
  { id: 'onyx-black', name: 'Onyx Black', color: '#08090a', metalness: 0.4, roughness: 0.35, swatch: ['#3a3c3f', '#0b0c0d'] },
  { id: 'aurora-silver', name: 'Aurora Silver', color: '#b9bab8', metalness: 0.75, roughness: 0.34, swatch: ['#e6e6e4', '#a2a4a4'] },
  { id: 'denim-blue', name: 'Denim Blue', color: '#1a2f4e', metalness: 0.5, roughness: 0.38, swatch: ['#45597a', '#1a2a42'] },
  { id: 'sand-dune', name: 'Sand Dune', color: '#a39683', metalness: 0.5, roughness: 0.4, swatch: ['#cfc4b3', '#958973'] },
  { id: 'forest-lake', name: 'Forest Lake', color: '#263b39', metalness: 0.5, roughness: 0.38, swatch: ['#546a67', '#223331'] },
];

export const DEFAULT_PAINT = 'mulberry-red';
/** Paint ids are either a factory colour or the visitor's own mix, written as `#rrggbb`. */
export const isCustomPaint = (id: string) => /^#[0-9a-f]{6}$/i.test(id);

export function findPaint(id: string): Paint {
  const factory = paints.find((p) => p.id === id);
  if (factory) return factory;
  if (isCustomPaint(id)) return { id, name: id.toUpperCase(), color: id, metalness: 0.35, roughness: 0.38, swatch: [id, id] };
  return paints.find((p) => p.id === DEFAULT_PAINT)!;
}
