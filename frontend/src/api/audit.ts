import type { AuditLog, PaginatedResponse } from '../types/api';
import { apiRequest } from './client';

export function listAuditLogs(
  page = 1,
  pageSize = 20,
  signal?: AbortSignal,
): Promise<PaginatedResponse<AuditLog>> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiRequest<PaginatedResponse<AuditLog>>(`/audit-logs?${params.toString()}`, { signal });
}
