import type {
  AuthSession,
  LoginPayload,
  MeResponse,
  RegisterPayload,
} from '../types/api';
import { apiRequest } from './client';

export function registerAccount(payload: RegisterPayload): Promise<AuthSession> {
  return apiRequest<AuthSession>('/auth/register', { method: 'POST', body: payload });
}

export function loginAccount(payload: LoginPayload): Promise<AuthSession> {
  return apiRequest<AuthSession>('/auth/login', { method: 'POST', body: payload });
}

export function logoutAccount(): Promise<{ status: string }> {
  return apiRequest<{ status: string }>('/auth/logout', { method: 'POST' });
}

export function fetchMe(signal?: AbortSignal): Promise<MeResponse> {
  return apiRequest<MeResponse>('/auth/me', { signal });
}

export function switchOrganization(orgId: string): Promise<AuthSession> {
  return apiRequest<AuthSession>('/auth/switch-org', {
    method: 'POST',
    body: { org_id: orgId },
  });
}
