import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/useAuth';

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function RegisterPage() {
  const { session, isLoading, register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgSlug, setOrgSlug] = useState('');
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && session) {
    return <Navigate to="/projects" replace />;
  }

  function handleOrgNameChange(value: string) {
    setOrgName(value);
    if (!slugEditedManually) {
      setOrgSlug(toSlug(value));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        organization_name: orgName.trim(),
        organization_slug: orgSlug.trim().toLowerCase(),
      });
      navigate('/projects', { replace: true });
    } catch (err) {
      setError(formatApiError(err, 'No se pudo crear la cuenta.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 px-4 py-12">
      <section className="w-full max-w-md rounded-xl border border-neutral-800 bg-neutral-900/60 p-6 sm:p-8">
        <p className="font-mono text-xs uppercase tracking-wider text-neutral-400">
          SaaS Multi-Tenant RBAC
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-50">
          Crear organización
        </h1>
        <p className="mt-1 text-sm text-neutral-400">
          Tu usuario inicial quedará registrado con rol ADMIN dentro del nuevo tenant.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reg-fullname" className="block text-sm font-medium text-neutral-200">
              Nombre completo
            </label>
            <input
              id="reg-fullname"
              type="text"
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Fabricio Bernales"
              className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-neutral-200">
              Correo electrónico
            </label>
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fabricio@acme.dev"
              className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-neutral-200">
              Contraseña (mínimo 8 caracteres)
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
            />
          </div>

          <div>
            <label htmlFor="reg-org-name" className="block text-sm font-medium text-neutral-200">
              Nombre de la organización
            </label>
            <input
              id="reg-org-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={orgName}
              onChange={(e) => handleOrgNameChange(e.target.value)}
              placeholder="Acme Security"
              className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
            />
          </div>

          <div>
            <label htmlFor="reg-org-slug" className="block text-sm font-medium text-neutral-200">
              Slug del tenant
            </label>
            <input
              id="reg-org-slug"
              type="text"
              required
              minLength={2}
              maxLength={64}
              pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
              value={orgSlug}
              onChange={(e) => {
                setSlugEditedManually(true);
                setOrgSlug(e.target.value);
              }}
              placeholder="acme-security"
              className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-sm text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
            />
            <p className="mt-1 text-xs text-neutral-500">
              Solo minúsculas, números y guiones (ej. acme-security).
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-neutral-100 px-4 py-2.5 text-sm font-medium text-neutral-950 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-100 disabled:opacity-60"
          >
            {submitting ? 'Creando...' : 'Crear organización'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-400">
          ¿Ya tienes cuenta?{' '}
          <Link
            to="/login"
            className="font-medium text-neutral-100 underline decoration-neutral-600 underline-offset-4 hover:decoration-neutral-300"
          >
            Iniciar sesión
          </Link>
        </p>
      </section>
    </div>
  );
}
