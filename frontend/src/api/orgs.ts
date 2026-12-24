import type {
  AddMemberPayload,
  Member,
  Organization,
  UpdateMemberRolePayload,
} from '../types/api';
import { apiRequest } from './client';

export function fetchOrganization(signal?: AbortSignal): Promise<Organization> {
  return apiRequest<Organization>('/org', { signal });
}

export function listMembers(signal?: AbortSignal): Promise<Member[]> {
  return apiRequest<Member[]>('/org/members', { signal });
}

export function addMember(payload: AddMemberPayload): Promise<Member> {
  return apiRequest<Member>('/org/members', { method: 'POST', body: payload });
}

export function updateMemberRole(
  userId: string,
  payload: UpdateMemberRolePayload,
): Promise<Member> {
  return apiRequest<Member>(`/org/members/${userId}`, { method: 'PATCH', body: payload });
}

export function removeMember(userId: string): Promise<void> {
  return apiRequest<void>(`/org/members/${userId}`, { method: 'DELETE' });
}
