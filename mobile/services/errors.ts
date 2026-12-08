/**
 * Erreurs d'API normalisées.
 *
 * Le backend renvoie des erreurs JSON { detail, code } (src/cerealis/api/main.py) :
 * not_ready (503), forecast_error, validation_error (422), internal_error (500).
 * La sécurité (security.py) renvoie 401 (en-tête manquant), 403 (clé invalide) et 503 si la
 * clé n'est pas configurée côté serveur. nginx peut renvoyer 502/504 (API injoignable).
 */

export type ApiErrorKind =
  | 'config' // URL de base absente ou invalide
  | 'network' // serveur injoignable (Wi-Fi, pare-feu, IP)
  | 'timeout'
  | 'unauthorized' // 401
  | 'forbidden' // 403
  | 'not_found' // 404
  | 'conflict' // 409
  | 'validation' // 422
  | 'not_ready' // 503 : données ou modèle non chargés
  | 'gateway' // 502 / 504 : nginx ne joint pas l'API
  | 'server' // autre 5xx
  | 'invalid_response'; // corps illisible

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly code: string | null;
  readonly detail: unknown;
  readonly path: string;

  constructor(args: { kind: ApiErrorKind; status: number; message: string; path: string; code?: string | null; detail?: unknown }) {
    super(args.message);
    this.name = 'ApiError';
    this.kind = args.kind;
    this.status = args.status;
    this.code = args.code ?? null;
    this.detail = args.detail;
    this.path = args.path;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

export function kindFromStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 422) return 'validation';
  if (status === 503) return 'not_ready';
  if (status === 502 || status === 504) return 'gateway';
  return 'server';
}

export interface ErrorDescription {
  title: string;
  message: string;
  /** Piste concrète pour la démonstration (réseau, Docker, proxy). */
  hint: string | null;
  /** Une nouvelle tentative a-t-elle des chances d'aboutir ? */
  retryable: boolean;
}

/** Message utilisateur en français pour toute erreur levée par la couche API. */
export function describeError(error: unknown): ErrorDescription {
  if (!isApiError(error)) {
    return { title: 'Erreur inattendue', message: error instanceof Error ? error.message : String(error), hint: null, retryable: true };
  }
  const serverDetail = error.message;
  switch (error.kind) {
    case 'config':
      return { title: 'Serveur non configuré', message: serverDetail, hint: null, retryable: false };
    case 'network':
      return {
        title: 'Serveur injoignable',
        message: "Impossible de joindre le serveur CEREALIS.",
        hint: "Vérifiez que le téléphone est sur le même Wi-Fi que le PC, que Docker tourne (port 8090) et que le pare-feu Windows autorise ce port.",
        retryable: true,
      };
    case 'timeout':
      return { title: 'Délai dépassé', message: 'Le serveur met trop de temps à répondre.', hint: 'Réessayez dans un instant.', retryable: true };
    case 'unauthorized':
      return {
        title: 'Accès refusé (401)',
        message: "La requête est arrivée à l'API sans clé.",
        hint: "L'URL de base doit viser le proxy nginx (port 8090), pas l'API directe (8010).",
        retryable: false,
      };
    case 'forbidden':
      return {
        title: 'Accès interdit (403)',
        message: serverDetail,
        hint: 'La clé configurée côté serveur est refusée, ou cette route est bloquée par le proxy.',
        retryable: false,
      };
    case 'not_found':
      return { title: 'Introuvable', message: serverDetail, hint: null, retryable: false };
    case 'conflict':
      return { title: 'Requête impossible', message: serverDetail, hint: null, retryable: false };
    case 'validation':
      return { title: 'Paramètres refusés', message: serverDetail, hint: null, retryable: false };
    case 'not_ready':
      return {
        title: 'Données non disponibles',
        message: serverDetail,
        hint: "Le serveur répond mais ses données ou son modèle ne sont pas chargés. Aucune valeur n'est affichée tant qu'ils ne le sont pas.",
        retryable: true,
      };
    case 'gateway':
      return {
        title: 'API indisponible',
        message: "Le proxy répond mais ne joint pas l'API.",
        hint: 'Vérifiez le conteneur « api » (docker compose ps).',
        retryable: true,
      };
    case 'invalid_response':
      return { title: 'Réponse illisible', message: serverDetail, hint: "L'URL de base pointe-t-elle bien vers CEREALIS ?", retryable: true };
    case 'server':
    default:
      return { title: `Erreur serveur (${error.status})`, message: serverDetail, hint: null, retryable: true };
  }
}
