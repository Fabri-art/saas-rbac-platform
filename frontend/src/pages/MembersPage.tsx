import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatApiError } from '../api/client';
import { addMember, listMembers, removeMember, updateMemberRole } from '../api/orgs';
import { RoleBadge } from '../components/RoleBadge';
import { RoleGuard } from '../components/RoleGuard';
import { useAuth } from '../context/useAuth';
import type { Member, Role } from '../types/api';

const ROLES: Role[] = ['ADMIN', 'MEMBER', 'VIEWER'];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-PE', { dateStyle: 'medium' });
}

export function MembersPage() {
  const { session, refreshSession } = useAuth();
  const activeOrgId = session?.active_org.id;

  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('MEMBER');
  const [adding, setAdding] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadMembers = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await listMembers(signal);
      setMembers(data);
    } catch (err) {
      if (signal?.aborted) return;
      setError(formatApiError(err, 'No se pudo cargar la lista de miembros.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeOrgId) return;
    setNotice(null);
    const controller = new AbortController();
    void loadMembers(controller.signal);
    return () => controller.abort();
  }, [activeOrgId, loadMembers]);

  async function handleAddMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setAdding(true);
    try {
      await addMember({ email: inviteEmail.trim(), role: inviteRole });
      setInviteEmail('');
      setNotice('Miembro agregado a la organización.');
      await loadMembers();
    } catch (err) {
      setError(formatApiError(err, 'No se pudo agregar al miembro.'));
    } finally {
      setAdding(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: Role) {
    setError(null);
    setNotice(null);
    setBusyUserId(userId);
    try {
      await updateMemberRole(userId, { role: nextRole });
      await loadMembers();
      if (userId === session?.user.id) {
        await refreshSession();
      }
      setNotice('Rol actualizado correctamente.');
    } catch (err) {
      setError(formatApiError(err, 'No se pudo actualizar el rol.'));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRemove(userId: string) {
    setError(null);
    setNotice(null);
    setBusyUserId(userId);
    try {
      await removeMember(userId);
      if (userId === session?.user.id) {
        await refreshSession();
        return;
      }
      await loadMembers();
      setNotice('Miembro eliminado de la organización.');
    } catch (err) {
      setError(formatApiError(err, 'No se pudo eliminar al miembro.'));
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-50">Miembros</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Usuarios con membresía activa en{' '}
          <span className="text-neutral-200">{session?.active_org.name}</span>.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
        >
          {notice}
        </div>
      )}

      <RoleGuard allowed={['ADMIN']}>
        <form
          onSubmit={(e) => void handleAddMember(e)}
          className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-5"
        >
          <h2 className="text-sm font-semibold text-neutral-100">Agregar miembro existente</h2>
          <p className="mt-1 text-xs text-neutral-400">
            Ingresa el correo de un usuario registrado en la plataforma y asígnale su rol en este
            tenant.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="member-email" className="block text-xs font-medium text-neutral-300">
                Correo del usuario
              </label>
              <input
                id="member-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="usuario@empresa.com"
                className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500"
              />
            </div>
            <div className="sm:w-40">
              <label htmlFor="member-role" className="block text-xs font-medium text-neutral-300">
                Rol
              </label>
              <select
                id="member-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as Role)}
                className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100"
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={adding}
              className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-neutral-200 disabled:opacity-60"
            >
              {adding ? 'Agregando...' : 'Agregar'}
            </button>
          </div>
        </form>
      </RoleGuard>

      {loading ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-label="Cargando miembros">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-16 animate-pulse rounded-xl bg-neutral-900" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800 bg-neutral-900/40">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-neutral-900/80 text-xs uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3 font-medium">Usuario</th>
                <th className="px-4 py-3 font-medium">Rol</th>
                <th className="px-4 py-3 font-medium">Ingreso</th>
                <RoleGuard allowed={['ADMIN']}>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </RoleGuard>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {members.map((member) => {
                const isBusy = busyUserId === member.user_id;
                const isCurrentUser = member.user_id === session?.user.id;
                return (
                  <tr key={member.user_id}>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-neutral-100">
                        {member.full_name}
                        {isCurrentUser && (
                          <span className="ml-2 text-xs font-normal text-neutral-500">(tú)</span>
                        )}
                      </p>
                      <p className="text-xs text-neutral-400">{member.email}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <RoleBadge role={member.role} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-400">
                      {formatDate(member.joined_at)}
                    </td>
                    <RoleGuard allowed={['ADMIN']}>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <select
                            aria-label={`Cambiar rol de ${member.email}`}
                            value={member.role}
                            disabled={isBusy}
                            onChange={(e) =>
                              void handleRoleChange(member.user_id, e.target.value as Role)
                            }
                            className="rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1 text-xs text-neutral-100 disabled:opacity-50"
                          >
                            {ROLES.map((role) => (
                              <option key={role} value={role}>
                                {role}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRemove(member.user_id)}
                            className="rounded-md border border-red-500/40 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </RoleGuard>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
