/**
 * Transport HTTP minimal (fetch) vers le proxy CEREALIS.
 *
 * Volontairement : aucun en-tête d'authentification. nginx ajoute X-API-Key côté serveur.
 */
import { API_PREFIX, baseUrlCheck, DEFAULT_TIMEOUT_MS } from './config';
import { ApiError, kindFromStatus } from './errors';

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  params?: QueryParams;
  body?: unknown;
  timeoutMs?: number;
  /** Signal d'annulation (fourni par React Query). */
  signal?: AbortSignal;
}

export interface HttpClient {
  get<T>(path: string, options?: RequestOptions): Promise<T>;
  post<T>(path: string, body: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T>;
  readonly baseUrl: string | null;
}

export function buildUrl(baseUrl: string, path: string, params?: QueryParams): string {
  const query = Object.entries(params ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${baseUrl}${API_PREFIX}${path}${query ? `?${query}` : ''}`;
}

function detailMessage(body: unknown, status: number): { message: string; code: string | null } {
  if (body && typeof body === 'object') {
    const b = body as { detail?: unknown; code?: unknown };
    const code = typeof b.code === 'string' ? b.code : null;
    if (typeof b.detail === 'string') return { message: b.detail, code };
  }
  return { message: `Erreur HTTP ${status}`, code: null };
}

/**
 * Crée un client. `fetchImpl` est injectable pour les tests ; `baseUrl` null signifie
 * « non configuré » et toute requête échoue alors avec une erreur `config`.
 */
export function createHttpClient(baseUrl: string | null, fetchImpl: typeof fetch = fetch, configError?: string): HttpClient {
  async function request<T>(method: 'GET' | 'POST', path: string, options: RequestOptions = {}): Promise<T> {
    if (!baseUrl) {
      throw new ApiError({ kind: 'config', status: 0, path, message: configError ?? "URL de base de l'API non configurée." });
    }
    const url = buildUrl(baseUrl, path, options.params);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const onAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onAbort);

    let res: Response;
    try {
      res = await fetchImpl(url, {
        method,
        headers: method === 'POST' ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
        body: method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
        signal: controller.signal,
      });
    } catch (e) {
      if (timedOut) throw new ApiError({ kind: 'timeout', status: 0, path, message: 'Délai de réponse dépassé.', detail: e });
      if (options.signal?.aborted) throw e; // annulation volontaire : on laisse React Query la gérer
      throw new ApiError({ kind: 'network', status: 0, path, message: 'Réseau indisponible.', detail: e });
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
    }

    const text = await res.text().catch(() => '');
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = undefined; // corps non JSON (page HTML d'erreur nginx, mauvais serveur…)
      }
    }

    if (!res.ok) {
      const { message, code } = detailMessage(body, res.status);
      throw new ApiError({ kind: kindFromStatus(res.status), status: res.status, path, message, code, detail: body });
    }
    if (body === undefined) {
      throw new ApiError({ kind: 'invalid_response', status: res.status, path, message: 'Le serveur a renvoyé une réponse qui n’est pas du JSON.' });
    }
    return body as T;
  }

  return {
    baseUrl,
    get: (path, options) => request('GET', path, options),
    post: (path, body, options) => request('POST', path, { ...options, body }),
  };
}

/** Client de l'application, construit à partir de EXPO_PUBLIC_API_BASE_URL. */
export const http: HttpClient = baseUrlCheck.ok
  ? createHttpClient(baseUrlCheck.url)
  : createHttpClient(null, fetch, baseUrlCheck.reason);
