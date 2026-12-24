import type { ReactNode } from 'react';
import { useAuth } from '../context/useAuth';
import type { Role } from '../types/api';

interface RoleGuardProps {
  allowed: Role[];
  fallback?: ReactNode;
  children: ReactNode;
}

// UI-only convenience guard; authoritative RBAC enforcement always lives on the backend API.
export function RoleGuard({ allowed, fallback = null, children }: RoleGuardProps) {
  const { session } = useAuth();
  if (!session || !allowed.includes(session.role)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}
