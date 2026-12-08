import type { Legend } from '@/types/api';

export const NO_VALUE_COLOR = '#D5CDBB';

/** Classe de couleur de la carte, selon la légende servie par l'API (bornes inférieures incluses). */
export function colorFor(value: number | null | undefined, legend: Legend): string {
  if (value === null || value === undefined || Number.isNaN(value)) return NO_VALUE_COLOR;
  const i = legend.bins_qx_ha.filter((b) => value >= b).length;
  return legend.colors[i] ?? NO_VALUE_COLOR;
}

export function legendLabels(legend: Legend): string[] {
  const b = legend.bins_qx_ha;
  return legend.colors.map((_, i) => (i === 0 ? `< ${b[0]}` : i === b.length ? `≥ ${b[i - 1]}` : `${b[i - 1]}–${b[i]}`));
}

/** Haut d'axe « rond » au-dessus du maximum. */
export function niceMax(max: number): number {
  if (!(max > 0)) return 1;
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * step).find((v) => v >= max) ?? 10 * step;
}

export const KIND_LABELS: Record<string, string> = {
  observed: 'Observé',
  missing: 'Non publié',
  backtest: 'Backtest (hors échantillon)',
  forecast: 'Prévision',
  observed_only: 'Observé seul',
  insufficient_history: 'Historique insuffisant',
  not_modeled: 'Non modélisée',
};

/** Recherche insensible à la casse et aux accents. */
export const normalize = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
