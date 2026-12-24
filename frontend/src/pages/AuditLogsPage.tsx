import { useCallback, useEffect, useState } from 'react';
import { listAuditLogs } from '../api/audit';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/useAuth';
import type { AuditLog, PaginationMeta } from '../types/api';

const PAGE_SIZE = 20;

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
}

export function AuditLogsPage() {
  const { session } = useAuth();
  const activeOrgId = session?.active_org.id;

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    page_size: PAGE_SIZE,
    total_items: 0,
    total_pages: 0,
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async (targetPage: number, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const response = await listAuditLogs(targetPage, PAGE_SIZE, signal);
      setLogs(response.data);
      setPagination(response.pagination);
    } catch (err) {
      if (signal?.aborted) return;
      setError(formatApiError(err, 'No se pudieron cargar los registros de auditoría.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPage(1);
  }, [activeOrgId]);

  useEffect(() => {
    if (!activeOrgId) return;
    const controller = new AbortController();
    void loadLogs(page, controller.signal);
    return () => controller.abort();
  }, [activeOrgId, page, loadLogs]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-50">Auditoría</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Eventos de seguridad y mutaciones registrados en{' '}
          <span className="text-neutral-200">{session?.active_org.name}</span> (solo ADMIN).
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

      {loading ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-label="Cargando auditoría">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-12 animate-pulse rounded-lg bg-neutral-900" />
          ))}
        </div>
      ) : logs.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-neutral-800 bg-neutral-900/40 px-6 py-12 text-center text-sm text-neutral-400"
        >
          No hay eventos registrados aún.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800 bg-neutral-900/40">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-neutral-900/80 text-xs uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3 font-medium">Evento</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Objetivo</th>
                <th className="px-4 py-3 font-medium">Fecha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {logs.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-4 py-3">
                    <span className="rounded bg-neutral-800 px-2 py-0.5 font-mono text-xs text-neutral-200">
                      {entry.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-neutral-400">
                    {entry.actor_user_id ? entry.actor_user_id.slice(0, 8) : 'sistema'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-neutral-400">
                    {entry.target_id ? entry.target_id.slice(0, 8) : '-'}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-400">
                    {formatTimestamp(entry.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination.total_pages > 1 && (
        <div className="flex items-center justify-between border-t border-neutral-800 pt-4 text-sm text-neutral-400">
          <span>
            Página {pagination.page} de {pagination.total_pages} ({pagination.total_items} eventos)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-900 disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page >= pagination.total_pages}
              onClick={() => setPage((p) => Math.min(pagination.total_pages, p + 1))}
              className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-900 disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
