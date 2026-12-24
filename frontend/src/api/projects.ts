import type {
  PaginatedResponse,
  Project,
  ProjectCreatePayload,
  ProjectUpdatePayload,
} from '../types/api';
import { apiRequest } from './client';

export function listProjects(
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<PaginatedResponse<Project>> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiRequest<PaginatedResponse<Project>>(`/projects?${params.toString()}`, { signal });
}

export function createProject(payload: ProjectCreatePayload): Promise<Project> {
  return apiRequest<Project>('/projects', { method: 'POST', body: payload });
}

export function updateProject(
  projectId: string,
  payload: ProjectUpdatePayload,
): Promise<Project> {
  return apiRequest<Project>(`/projects/${projectId}`, { method: 'PATCH', body: payload });
}

export function deleteProject(projectId: string): Promise<void> {
  return apiRequest<void>(`/projects/${projectId}`, { method: 'DELETE' });
}
