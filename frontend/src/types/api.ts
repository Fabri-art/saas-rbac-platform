export type Role = 'ADMIN' | 'MEMBER' | 'VIEWER';

export type ProjectStatus = 'ACTIVE' | 'ARCHIVED';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
}

export interface OrgMembershipSummary {
  org_id: string;
  org_name: string;
  org_slug: string;
  role: Role;
}

export interface AuthSession {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: User;
  active_org: Organization;
  role: Role;
}

export interface MeResponse {
  user: User;
  active_org: Organization;
  role: Role;
  organizations: OrgMembershipSummary[];
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  organization_name: string;
  organization_slug: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  org_id?: string;
}

export interface Member {
  user_id: string;
  email: string;
  full_name: string;
  role: Role;
  joined_at: string;
}

export interface AddMemberPayload {
  email: string;
  role: Role;
}

export interface UpdateMemberRolePayload {
  role: Role;
}

export interface Project {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectCreatePayload {
  name: string;
  description?: string | null;
  status?: ProjectStatus;
}

export interface ProjectUpdatePayload {
  name?: string;
  description?: string | null;
  status?: ProjectStatus;
}

export interface AuditLog {
  id: string;
  org_id: string;
  actor_user_id: string | null;
  action: string;
  target_id: string | null;
  created_at: string;
}

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PaginationMeta;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorEnvelope {
  error: ApiErrorBody;
}
