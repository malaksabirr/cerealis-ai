/**
 * Client HTTP de l'API CEREALIS. Les requêtes passent par /api (proxy Vite en
 * développement, nginx en production) qui ajoute l'en-tête X-API-Key côté
 * serveur : aucun secret n'est présent dans le navigateur.
 */
export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

const BASE = "/api/v1";
export const LAST_SYNC_KEY = "cerealis:last-sync";

function recordSync() {
  try {
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
    window.dispatchEvent(new Event("cerealis:sync"));
  } catch {
    /* stockage indisponible (navigation privée) */
  }
}

export async function apiGet<T>(path: string, params?: Record<string, string | number | undefined | null>): Promise<T> {
  const url = new URL(BASE + path, window.location.origin);
  Object.entries(params ?? {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  });
  return request<T>(url.toString(), { method: "GET" });
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request<T>(new URL(BASE + path, window.location.origin).toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { Accept: "application/json", ...(init.headers ?? {}) } });
  } catch (e) {
    throw new ApiError(0, "Réseau indisponible", e);
  }
  if (!res.ok) {
    let detail: unknown = null;
    try {
      detail = await res.json();
    } catch {
      /* corps non JSON */
    }
    const msg =
      (detail && typeof detail === "object" && "detail" in detail && typeof (detail as { detail: unknown }).detail === "string"
        ? (detail as { detail: string }).detail
        : null) ?? `Erreur ${res.status}`;
    throw new ApiError(res.status, msg, detail);
  }
  if (navigator.onLine) recordSync();
  return (await res.json()) as T;
}

export function apiUrl(path: string, params?: Record<string, string | number | undefined>): string {
  const url = new URL(BASE + path, window.location.origin);
  Object.entries(params ?? {}).forEach(([k, v]) => v !== undefined && url.searchParams.set(k, String(v)));
  return url.toString();
}
