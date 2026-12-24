import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import type { Role } from '../types/api';

interface ProtectedRouteProps {
  allowedRoles?: Role[];
  children: ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { session, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-neutral-950 text-sm text-neutral-400"
        role="status"
        aria-busy="true"
      >
        Verificando sesión...
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return (
      <section className="rounded-lg border border-neutral-800 bg-neutral-900/60 p-6">
        <p className="font-mono text-xs uppercase tracking-wider text-neutral-400">403 Forbidden</p>
        <h1 className="mt-1 text-lg font-semibold text-neutral-100">Acceso restringido</h1>
        <p className="mt-2 text-sm text-neutral-400">
          Esta sección requiere rol{' '}
          <span className="font-mono text-neutral-200">{allowedRoles.join(' / ')}</span>. Tu rol
          actual en <span className="text-neutral-200">{session.active_org.name}</span> es{' '}
          <span className="font-mono text-neutral-200">{session.role}</span>.
        </p>
      </section>
    );
  }

  return <>{children}</>;
}
