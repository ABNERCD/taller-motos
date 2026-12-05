/**
 * ============================================================================
 * CLIENTE DE API EN LA NUBE (RENDER + NEON POSTGRESQL)
 * ============================================================================
 * Comunica el motor Local-First (Dexie / IndexedDB) con la API Express alojada
 * en Render, la cual persiste de forma segura en Neon PostgreSQL.
 *
 * En producción sobre Render (`taller-motos-service`), el frontend y `/api`
 * viven en el mismo dominio, por lo que funciona automáticamente sin que el
 * usuario tenga que pegar ninguna URL o credencial manual.
 */

const STORAGE_API_URL_KEY = 'taller_api_base_url';
const STORAGE_TOKEN_KEY = 'taller_access_token';

const envApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim();

/**
 * Obtiene la URL base de la API. Por defecto usa el mismo dominio actual (`""`),
 * permitiendo que `/api/...` funcione directo en Render y con el proxy de Vite.
 */
export function getApiBaseUrl(): string {
  if (typeof localStorage !== 'undefined') {
    const custom = localStorage.getItem(STORAGE_API_URL_KEY)?.trim();
    if (custom) return custom.replace(/\/+$/, '');
  }
  if (envApiUrl) return envApiUrl.replace(/\/+$/, '');
  return '';
}

export function getAccessToken(): string {
  if (typeof localStorage === 'undefined') return '';
  return localStorage.getItem(STORAGE_TOKEN_KEY)?.trim() || '';
}

export function saveCloudSettings(apiUrl: string, accessToken: string): void {
  if (apiUrl.trim()) {
    localStorage.setItem(STORAGE_API_URL_KEY, apiUrl.trim().replace(/\/+$/, ''));
  } else {
    localStorage.removeItem(STORAGE_API_URL_KEY);
  }

  if (accessToken.trim()) {
    localStorage.setItem(STORAGE_TOKEN_KEY, accessToken.trim());
  } else {
    localStorage.removeItem(STORAGE_TOKEN_KEY);
  }
}

function buildHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  const token = getAccessToken();
  if (token) {
    headers['x-taller-token'] = token;
  }
  return headers;
}

export interface ApiHealthStatus {
  ok: boolean;
  dbConnected: boolean;
  authRequired?: boolean;
  error?: string;
}

/**
 * Verifica si el servidor API está accesible y conectado a Neon PostgreSQL.
 */
export async function checkApiHealth(): Promise<ApiHealthStatus> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/health`, {
      method: 'GET',
      headers: buildHeaders()
    });
    if (!res.ok) {
      return { ok: false, dbConnected: false };
    }
    return (await res.json()) as ApiHealthStatus;
  } catch {
    return { ok: false, dbConnected: false };
  }
}

/**
 * Petición genérica JSON hacia la API de Render + Neon.
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${endpoint}`, {
    ...options,
    headers: {
      ...buildHeaders(),
      ...(options.headers || {})
    }
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data;
}
