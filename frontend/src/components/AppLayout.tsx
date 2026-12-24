import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/useAuth';
import { RoleBadge } from './RoleBadge';
import { RoleGuard } from './RoleGuard';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-neutral-800 text-neutral-50'
      : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'
  }`;

export function AppLayout() {
  const { session, isSwitchingOrg, switchOrg, logout } = useAuth();
  const navigate = useNavigate();
  const [switchError, setSwitchError] = useState<string | null>(null);

  if (!session) {
    return null;
  }

  async function handleOrgChange(nextOrgId: string) {
    setSwitchError(null);
    try {
      await switchOrg(nextOrgId);
    } catch (err) {
      setSwitchError(formatApiError(err, 'No se pudo cambiar de organización.'));
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 md:flex">
      <aside className="border-b border-neutral-800 bg-neutral-950 md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-b-0">
        <div className="border-b border-neutral-800 px-5 py-4">
          <p className="font-mono text-xs uppercase tracking-wider text-neutral-500">
            SaaS Multi-Tenant
          </p>
          <p className="mt-0.5 text-sm font-semibold text-neutral-100">Consola RBAC</p>
        </div>

        <div className="border-b border-neutral-800 px-5 py-4">
          <label
            htmlFor="org-switcher"
            className="block text-xs font-medium uppercase tracking-wider text-neutral-400"
          >
            Organización activa
          </label>
          <select
            id="org-switcher"
            value={session.active_org.id}
            disabled={isSwitchingOrg}
            onChange={(e) => void handleOrgChange(e.target.value)}
            className="mt-2 w-full rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-sm text-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300 disabled:opacity-60"
          >
            {session.organizations.map((org) => (
              <option key={org.org_id} value={org.org_id}>
                {org.org_name} ({org.role})
              </option>
            ))}
          </select>
          <p className="mt-1.5 font-mono text-xs text-neutral-500">
            slug: {session.active_org.slug}
          </p>
          {switchError && (
            <p role="alert" className="mt-2 text-xs text-red-400">
              {switchError}
            </p>
          )}
        </div>

        <nav aria-label="Navegación principal" className="flex-1 space-y-1 px-3 py-4">
          <NavLink to="/projects" className={navLinkClass}>
            Proyectos
          </NavLink>
          <NavLink to="/members" className={navLinkClass}>
            Miembros
          </NavLink>
          <RoleGuard allowed={['ADMIN']}>
            <NavLink to="/audit-logs" className={navLinkClass}>
              Auditoría
            </NavLink>
          </RoleGuard>
        </nav>

        <div className="border-t border-neutral-800 px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-neutral-100">
                {session.user.full_name}
              </p>
              <p className="truncate text-xs text-neutral-400">{session.user.email}</p>
            </div>
            <RoleBadge role={session.role} />
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-3 w-full rounded-md border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
          >
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 px-6 py-4">
          <div>
            <p className="text-xs text-neutral-400">Tenant activo</p>
            <p className="text-sm font-semibold text-neutral-100">{session.active_org.name}</p>
          </div>
          <div className="flex items-center gap-3 text-xs text-neutral-400">
            <span>Rol efectivo:</span>
            <RoleBadge role={session.role} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
