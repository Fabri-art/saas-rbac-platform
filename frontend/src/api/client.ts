import type { ApiErrorEnvelope } from '../types/api';

const DEFAULT_API_BASE_URL = 'http://localhost:8000/api/v1';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? DEFAULT_API_BASE_URL).replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function isErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  if (typeof value !== 'object' || value === null || !('error' in value)) {
    return false;
  }
  const inner = (value as { error: unknown }).error;
  return (
    typeof inner === 'object' &&
    inner !== null &&
    typeof (inner as { code?: unknown }).code === 'string' &&
    typeof (inner as { message?: unknown }).message === 'string'
  );
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  let serializedBody: string | undefined;

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    serializedBody = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'include',
      headers,
      body: serializedBody,
      signal: options.signal,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'No se pudo conectar con el servidor API.');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const data: unknown = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    if (isErrorEnvelope(data)) {
      throw new ApiError(response.status, data.error.code, data.error.message, data.error.details);
    }
    throw new ApiError(
      response.status,
      `HTTP_${response.status}`,
      'La solicitud no pudo completarse.',
    );
  }

  return data as T;
}

export function formatApiError(err: unknown, fallback = 'Ocurrió un error inesperado.'): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'INVALID_CREDENTIALS':
        return 'Correo o contraseña incorrectos.';
      case 'EMAIL_ALREADY_REGISTERED':
        return 'Ya existe una cuenta registrada con ese correo.';
      case 'ORG_SLUG_TAKEN':
        return 'Ese slug de organización ya está en uso.';
      case 'RATE_LIMITED':
        return 'Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.';
      case 'LAST_ADMIN_PROTECTED':
        return 'No se puede degradar ni eliminar al último ADMIN de la organización.';
      case 'ALREADY_MEMBER':
        return 'Ese usuario ya forma parte de la organización.';
      case 'USER_NOT_FOUND':
        return 'No existe un usuario registrado con ese correo.';
      case 'FORBIDDEN':
        return 'Tu rol actual no tiene permisos para realizar esta acción.';
      case 'RESOURCE_NOT_FOUND':
        return 'El recurso solicitado no existe en esta organización.';
      default:
        return err.message || fallback;
    }
  }
  return fallback;
}
