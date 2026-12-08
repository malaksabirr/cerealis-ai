/** Projection Mercator des géométries GeoJSON vers des chemins SVG (sans tuiles ni dépendance). */
import type { Ring, UnitCollection, UnitFeature } from '@/types/api';

export interface UnitPath { unitId: string; name: string; d: string }

const mercator = ([lon, lat]: [number, number]): [number, number] => {
  const phi = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [(lon * Math.PI) / 180, -Math.log(Math.tan(Math.PI / 4 + phi / 2))];
};

const rings = (f: UnitFeature): Ring[] => (f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat());

/** Ajuste la collection dans une largeur donnée ; la hauteur suit le rapport d'aspect. */
export function projectUnits(geo: UnitCollection, width: number, padding = 4): { height: number; paths: UnitPath[] } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const projected = geo.features.map((f) => ({
    f,
    rings: rings(f).map((ring) =>
      ring.map((pt) => {
        const [x, y] = mercator(pt);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        return [x, y] as const;
      }),
    ),
  }));
  if (!Number.isFinite(minX) || maxX === minX || width <= 2 * padding) return { height: 0, paths: [] };
  const k = (width - 2 * padding) / (maxX - minX);
  const height = (maxY - minY) * k + 2 * padding;
  const paths = projected.map(({ f, rings: rs }) => ({
    unitId: f.properties.unit_id,
    name: f.properties.name,
    d: rs
      .map((r) => r.map(([x, y], i) => `${i ? 'L' : 'M'}${((x - minX) * k + padding).toFixed(1)} ${((y - minY) * k + padding).toFixed(1)}`).join('') + 'Z')
      .join(''),
  }));
  return { height, paths };
}
