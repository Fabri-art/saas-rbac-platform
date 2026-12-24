import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatApiError } from '../api/client';
import { createProject, deleteProject, listProjects, updateProject } from '../api/projects';
import { RoleGuard } from '../components/RoleGuard';
import { useAuth } from '../context/useAuth';
import type { PaginationMeta, Project, ProjectStatus } from '../types/api';

const PAGE_SIZE = 8;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function ProjectsPage() {
  const { session } = useAuth();
  const activeOrgId = session?.active_org.id;

  const [projects, setProjects] = useState<Project[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    page_size: PAGE_SIZE,
    total_items: 0,
    total_pages: 0,
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editStatus, setEditStatus] = useState<ProjectStatus>('ACTIVE');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadProjects = useCallback(async (targetPage: number, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const response = await listProjects(targetPage, PAGE_SIZE, signal);
      setProjects(response.data);
      setPagination(response.pagination);
    } catch (err) {
      if (signal?.aborted) return;
      setError(formatApiError(err, 'No se pudieron cargar los proyectos.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPage(1);
    setEditingId(null);
    setShowCreateForm(false);
  }, [activeOrgId]);

  useEffect(() => {
    if (!activeOrgId) return;
    const controller = new AbortController();
    void loadProjects(page, controller.signal);
    return () => controller.abort();
  }, [activeOrgId, page, loadProjects]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      await createProject({
        name: newName.trim(),
        description: newDescription.trim() || null,
      });
      setNewName('');
      setNewDescription('');
      setShowCreateForm(false);
      setPage(1);
      await loadProjects(1);
    } catch (err) {
      setError(formatApiError(err, 'No se pudo crear el proyecto.'));
    } finally {
      setCreating(false);
    }
  }

  function startEdit(project: Project) {
    setEditingId(project.id);
    setEditName(project.name);
    setEditDescription(project.description ?? '');
    setEditStatus(project.status);
    setError(null);
  }

  async function handleSaveEdit(projectId: string) {
    setError(null);
    setSavingEdit(true);
    try {
      await updateProject(projectId, {
        name: editName.trim(),
        description: editDescription.trim() || null,
        status: editStatus,
      });
      setEditingId(null);
      await loadProjects(page);
    } catch (err) {
      setError(formatApiError(err, 'No se pudo actualizar el proyecto.'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(projectId: string) {
    setError(null);
    try {
      await deleteProject(projectId);
      const nextPage = projects.length === 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      await loadProjects(nextPage);
    } catch (err) {
      setError(formatApiError(err, 'No se pudo eliminar el proyecto.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-50">Proyectos</h1>
          <p className="mt-1 text-sm text-neutral-400">
            Recursos aislados al tenant <span className="text-neutral-200">{session?.active_org.name}</span>.
          </p>
        </div>

        <RoleGuard allowed={['ADMIN', 'MEMBER']}>
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-950 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-100"
          >
            {showCreateForm ? 'Cancelar' : 'Nuevo proyecto'}
          </button>
        </RoleGuard>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {error}
        </div>
      )}

      <RoleGuard allowed={['ADMIN', 'MEMBER']}>
        {showCreateForm && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-4 rounded-xl border border-neutral-800 bg-neutral-900/50 p-5"
          >
            <h2 className="text-sm font-semibold text-neutral-100">Crear proyecto</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="project-name" className="block text-xs font-medium text-neutral-300">
                  Nombre
                </label>
                <input
                  id="project-name"
                  type="text"
                  required
                  maxLength={120}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="API de Facturación"
                  className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
                />
              </div>
              <div>
                <label htmlFor="project-desc" className="block text-xs font-medium text-neutral-300">
                  Descripción (opcional)
                </label>
                <input
                  id="project-desc"
                  type="text"
                  maxLength={2000}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Servicio aislado por organización"
                  className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-neutral-200 disabled:opacity-60"
              >
                {creating ? 'Guardando...' : 'Guardar proyecto'}
              </button>
            </div>
          </form>
        )}
      </RoleGuard>

      {loading ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-label="Cargando proyectos">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-20 animate-pulse rounded-xl bg-neutral-900" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-neutral-800 bg-neutral-900/40 px-6 py-12 text-center"
        >
          <p className="text-sm font-medium text-neutral-200">
            No hay proyectos en esta organización todavía.
          </p>
          <p className="mt-1 text-xs text-neutral-400">
            Los usuarios con rol ADMIN o MEMBER pueden crear el primer proyecto.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/40">
          <ul className="divide-y divide-neutral-800">
            {projects.map((project) => {
              const isEditing = editingId === project.id;
              return (
                <li key={project.id} className="p-5">
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <input
                          aria-label="Editar nombre del proyecto"
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-neutral-100"
                        />
                        <input
                          aria-label="Editar descripción del proyecto"
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          placeholder="Descripción"
                          className="rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-neutral-100"
                        />
                        <select
                          aria-label="Editar estado del proyecto"
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as ProjectStatus)}
                          className="rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-neutral-100"
                        >
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="ARCHIVED">ARCHIVED</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingEdit || !editName.trim()}
                          onClick={() => void handleSaveEdit(project.id)}
                          className="rounded-md bg-neutral-100 px-3 py-1.5 text-xs font-medium text-neutral-950 hover:bg-neutral-200 disabled:opacity-60"
                        >
                          {savingEdit ? 'Guardando...' : 'Guardar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-neutral-800"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="text-base font-semibold text-neutral-100">
                            {project.name}
                          </h2>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-xs ${
                              project.status === 'ACTIVE'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                : 'border-neutral-700 bg-neutral-800 text-neutral-400'
                            }`}
                          >
                            {project.status}
                          </span>
                        </div>
                        {project.description && (
                          <p className="mt-1.5 text-sm text-neutral-400">{project.description}</p>
                        )}
                        <p className="mt-2 font-mono text-xs text-neutral-500">
                          ID: {project.id.slice(0, 8)} · Actualizado: {formatDate(project.updated_at)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <RoleGuard allowed={['ADMIN', 'MEMBER']}>
                          <button
                            type="button"
                            onClick={() => startEdit(project)}
                            className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-500 hover:bg-neutral-800"
                          >
                            Editar
                          </button>
                        </RoleGuard>
                        <RoleGuard allowed={['ADMIN']}>
                          <button
                            type="button"
                            onClick={() => void handleDelete(project.id)}
                            className="rounded-md border border-red-500/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10"
                          >
                            Eliminar
                          </button>
                        </RoleGuard>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {pagination.total_pages > 1 && (
        <div className="flex items-center justify-between border-t border-neutral-800 pt-4 text-sm text-neutral-400">
          <span>
            Página {pagination.page} de {pagination.total_pages} ({pagination.total_items}{' '}
            proyectos)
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
