import type { Role } from '@/types/api';

/**
 * Libellés des identifiants de modèles renvoyés par l'API (reports/train_summary.json,
 * MODEL_CARD.md). Un identifiant inconnu est affiché tel quel : jamais de nom inventé.
 */
const MODEL_LABELS: Record<string, string> = {
  baseline_hist_mean: 'Moyenne historique provinciale',
  baseline_last_value: 'Dernière valeur observée',
  rf_constrained_anomaly: 'Forêt aléatoire contrainte (anomalie)',
  rf_constrained_ratio: 'Forêt aléatoire contrainte (ratio)',
  hgb_constrained_ratio: 'Gradient boosting contraint (ratio)',
};

export function modelLabel(id: string | null | undefined): string {
  if (!id) return '—';
  return MODEL_LABELS[id] ?? id;
}

/**
 * Le champion est le seul modèle officiellement retenu ; le challenger ne doit jamais être
 * présenté comme déployé (cahier des charges §5, écran 5).
 */
export const ROLE_LABELS: Record<Role, { short: string; long: string }> = {
  champion: { short: 'Champion', long: 'Champion · modèle officiel' },
  challenger: { short: 'Challenger', long: 'Challenger · non retenu' },
};
