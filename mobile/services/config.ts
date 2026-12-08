/**
 * Configuration réseau de CEREALIS Mobile.
 *
 * L'application parle TOUJOURS au proxy nginx du conteneur `web` (port 8090), qui ajoute
 * l'en-tête X-API-Key côté serveur. Aucune clé n'existe côté client : seule l'URL de base,
 * qui n'est pas un secret, est fournie par EXPO_PUBLIC_API_BASE_URL (fichier mobile/.env).
 */

export const API_PREFIX = '/api/v1';

/** Port du conteneur `api` (FastAPI). Ne doit pas être utilisé par le mobile : il exige la clé. */
const DIRECT_API_PORT = '8010';

export type BaseUrlCheck =
  | { ok: true; url: string; warning: string | null }
  | { ok: false; reason: string };

/** Valide et normalise l'URL de base (sans barre finale, sans /api). */
export function checkBaseUrl(raw: string | undefined | null): BaseUrlCheck {
  const value = (raw ?? '').trim();
  if (!value) {
    return {
      ok: false,
      reason: "EXPO_PUBLIC_API_BASE_URL n'est pas défini. Copiez mobile/.env.example en mobile/.env et indiquez l'IP LAN du PC, port 8090.",
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, reason: `URL de base invalide : « ${value} ».` };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: `Protocole non pris en charge : « ${parsed.protocol} » (http ou https attendu).` };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, reason: "L'URL de base ne doit contenir ni paramètres ni fragment." };
  }
  const path = parsed.pathname.replace(/\/+$/, '');
  if (path.endsWith('/api/v1') || path.endsWith('/api')) {
    return { ok: false, reason: "Indiquez l'URL sans « /api/v1 » : le préfixe est ajouté par l'application." };
  }
  const url = `${parsed.protocol}//${parsed.host}${path}`;

  let warning: string | null = null;
  if (parsed.port === DIRECT_API_PORT) {
    warning = "Le port 8010 est l'API directe : elle exige la clé (réponses 401). Utilisez le proxy nginx sur le port 8090.";
  } else if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
    warning = "« localhost » désigne le téléphone lui-même : sur un iPhone, utilisez l'IP LAN du PC.";
  }
  return { ok: true, url, warning };
}

// Accès statique obligatoire : Expo n'injecte que `process.env.EXPO_PUBLIC_*` écrit en toutes lettres.
export const baseUrlCheck = checkBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL);

/** Délai par défaut d'une requête (ms). Les géométries, plus lourdes, ont leur propre délai. */
export const DEFAULT_TIMEOUT_MS = 15_000;
export const SLOW_TIMEOUT_MS = 30_000;
