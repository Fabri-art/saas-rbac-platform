import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/useAuth';

export function LoginPage() {
  const { session, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && session) {
    return <Navigate to="/projects" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login({ email: email.trim(), password });
      const redirectTo = (location.state as { from?: string } | null)?.from ?? '/projects';
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(formatApiError(err, 'No se pudo iniciar sesión.'));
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
          Iniciar sesión
        </h1>
        <p className="mt-1 text-sm text-neutral-400">
          Accede a tu organización con sesión protegida por cookie HttpOnly.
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
            <label htmlFor="login-email" className="block text-sm font-medium text-neutral-200">
              Correo electrónico
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@empresa.com"
              className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-neutral-200">
              Contraseña
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-neutral-100 px-4 py-2.5 text-sm font-medium text-neutral-950 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-100 disabled:opacity-60"
          >
            {submitting ? 'Ingresando...' : 'Entrar'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-400">
          ¿Aún no tienes organización?{' '}
          <Link
            to="/register"
            className="font-medium text-neutral-100 underline decoration-neutral-600 underline-offset-4 hover:decoration-neutral-300"
          >
            Crear cuenta
          </Link>
        </p>
      </section>
    </div>
  );
}
