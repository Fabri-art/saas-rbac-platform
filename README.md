# Plataforma SaaS Multi-Tenant con RBAC (`saas-rbac-platform`)

Monorepo full-stack de una plataforma SaaS multi-inquilino con aislamiento estricto por organización (`org_id`), autenticación JWT en cookies `HttpOnly` (`SameSite=Lax`) con soporte `Authorization: Bearer`, control de acceso basado en roles (**`ADMIN`**, **`MEMBER`**, **`VIEWER`**) y registro de auditoría.

- **Backend:** FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL 16, Argon2id (`pwdlib`) y PyJWT (`HS256`).
- **Frontend:** React 19, TypeScript, Vite 6, React Router y Tailwind CSS v4 (servido en contenedor con `nginx-unprivileged` no-root).

## Arquitectura y flujo multi-tenant / JWT

```mermaid
flowchart LR
    Browser["React + TypeScript SPA<br/>(credentials: 'include')"] -->|"Cookie HttpOnly (SameSite=Lax)<br/>o Authorization: Bearer"| API["FastAPI (/api/v1)<br/>CORS explícito + Security Headers"]
    API --> Guard["get_tenant_context + require_roles<br/>(Verifica JWT + revalida rol en BD)"]
    Guard -->|"WHERE org_id = ctx.org_id"| PG["PostgreSQL 16<br/>(organizations · users · memberships<br/>projects · audit_logs)"]
```

### Decisiones clave de seguridad (AppSec)
- **Aislamiento multi-tenant obligatorio:** ningún endpoint acepta `org_id` modificable desde el cliente; toda consulta sobre `projects`, `memberships` y `audit_logs` se filtra por el `org_id` del `TenantContext` validado.
- **Anti-enumeración cross-tenant (OWASP API1 / BOLA):** intentar leer, modificar o eliminar un `project_id` o `user_id` de otra organización devuelve **`404 Not Found`** (nunca `403`), evitando oráculos de existencia entre tenants.
- **Revalidación de rol en vivo:** en cada request autenticado se consulta `memberships` en PostgreSQL; si un `ADMIN` degrada a un `MEMBER` a `VIEWER`, el JWT ya emitido pierde permisos de escritura de inmediato sin esperar su expiración (`15 min`).
- **Protección del último administrador:** degradar o eliminar al último `ADMIN` de una organización devuelve **`409 Conflict`** (`LAST_ADMIN_PROTECTED`).
- **Endurecimiento transversal:** Argon2id para contraseñas, `JWT_SECRET` obligatorio por variable de entorno (≥ 32 caracteres), rate limiting en `/auth/login` y `/auth/register` (`429`), cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `CSP`) y sobres de error consistentes (`{"error": {"code", "message", "details?"}}`).

## Matriz de permisos RBAC (`/api/v1`)

| Endpoint | Descripción | `ADMIN` | `MEMBER` | `VIEWER` | Sin auth |
| --- | --- | :---: | :---: | :---: | :---: |
| `GET /health` | Estado de API y PostgreSQL | Sí | Sí | Sí | Sí |
| `POST /auth/register` | Crea usuario + organización inicial (`ADMIN`) | — | — | — | Sí |
| `POST /auth/login` | Autentica y emite cookie `HttpOnly` + Bearer | — | — | — | Sí |
| `POST /auth/logout` | Limpia cookie y registra evento de auditoría | Sí | Sí | Sí | `401` |
| `GET /auth/me` | Perfil, tenant activo, rol y organizaciones | Sí | Sí | Sí | `401` |
| `POST /auth/switch-org` | Cambia de tenant validando membresía en BD | Sí | Sí | Sí | `401` |
| `GET /org` | Información de la organización activa | Sí | Sí | Sí | `401` |
| `GET /org/members` | Lista miembros de la organización activa | Sí | Sí | Sí | `401` |
| `POST /org/members` | Agrega un usuario registrado con rol | Sí | `403` | `403` | `401` |
| `PATCH /org/members/{user_id}` | Actualiza rol (protege al último `ADMIN` con `409`) | Sí | `403` | `403` | `401` |
| `DELETE /org/members/{user_id}` | Elimina miembro (protege al último `ADMIN` con `409`) | Sí | `403` | `403` | `401` |
| `GET /projects` | Listado paginado de proyectos del tenant | Sí | Sí | Sí | `401` |
| `GET /projects/{id}` | Detalle de proyecto (`404` si es de otro tenant) | Sí | Sí | Sí | `401` |
| `POST /projects` | Crea un proyecto en el tenant activo | Sí | Sí | `403` | `401` |
| `PATCH /projects/{id}` | Actualización parcial (`404` cross-tenant) | Sí | Sí | `403` | `401` |
| `DELETE /projects/{id}` | Elimina proyecto (`404` cross-tenant) | Sí | `403` | `403` | `401` |
| `GET /audit-logs` | Registros paginados de auditoría del tenant | Sí | `403` | `403` | `401` |

## Estructura del monorepo

```text
saas-rbac-platform/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI, CORS, cabeceras de seguridad y /health
│   │   ├── config.py            # Settings tipados desde variables de entorno
│   │   ├── database.py          # Engine y sesiones SQLAlchemy 2.0
│   │   ├── models.py            # Organization, User, Membership, Project, AuditLog
│   │   ├── schemas.py           # Contratos Pydantic v2 (entrada/salida)
│   │   ├── security.py          # Argon2id + creación/validación JWT
│   │   ├── dependencies.py      # get_tenant_context, require_roles, rate limiter
│   │   ├── errors.py            # Manejadores globales de error
│   │   └── routers/             # auth.py, orgs.py, projects.py, audit.py
│   ├── alembic/                 # Migración 0001_initial_schema.py
│   ├── tests/                   # Suite pytest (auth, RBAC, aislamiento, último ADMIN)
│   ├── Dockerfile               # Python 3.12-slim + usuario no-root appuser
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── types/api.ts         # Contratos TS alineados con Pydantic
│   │   ├── api/                 # Cliente fetch con credentials: 'include'
│   │   ├── context/             # AuthContext + useAuth
│   │   ├── components/          # AppLayout, ProtectedRoute, RoleGuard, RoleBadge
│   │   └── pages/               # Login, Register, Projects, Members, AuditLogs
│   ├── Dockerfile               # Multi-stage node:22-alpine -> nginx-unprivileged
│   ├── nginx.conf
│   └── package.json
├── docker-compose.yml           # postgres (5433:5432) + backend (8000) + frontend (5173)
└── .env.example
```

## Cómo levantar el entorno

### Con Docker Compose (recomendado)

```powershell
Copy-Item .env.example .env
# Edita .env y define un JWT_SECRET aleatorio de al menos 32 caracteres
docker compose up -d --build
```

Servicios disponibles:
- **Frontend:** `http://localhost:5173`
- **Backend API / Swagger:** `http://localhost:8000/api/v1/health` y `http://localhost:8000/docs`
- **PostgreSQL 16 (host):** `localhost:5433` *(el puerto por defecto `5433` evita colisiones con instalaciones locales de PostgreSQL en `5432`)*.

### Desarrollo local (sin contenerizar frontend/backend)

```powershell
# Backend (desde backend/)
uv sync --python 3.12
uv run pytest -v
uv run ruff check app tests alembic

# Frontend (desde frontend/)
npm install
npm run typecheck
npm run lint
npm run build
npm run dev
```

## Verificaciones ejecutadas

- **Backend (`pytest` contra PostgreSQL 16 real con `TEST_DATABASE_URL`):** `12 passed in 5.49s` (registro con cookie `HttpOnly`/`SameSite=lax`, login Bearer, logout, `switch-org`, rate limiting `429`, matriz RBAC completa, degradación inmediata de rol sobre JWT existente, aislamiento cross-tenant `404`, protección `409` del último `ADMIN`, `audit-logs` y paginación).
- **Linter backend (`uv run ruff check app tests alembic`):** `All checks passed!`.
- **Migraciones Alembic:** `upgrade head` → `downgrade base` → `upgrade head` y despliegue real en `PostgresqlImpl` verificados sin errores.
- **Frontend:** `npm run typecheck` (`tsc --noEmit`), `npm run lint` (`eslint .`) y `npm run build` (`vite build`, `912ms`) en verde con `0` vulnerabilidades en `npm audit`.
- **Contenedores:** `docker compose config --quiet`, build multi-stage de `backend` y `frontend` (`nginx-unprivileged`) y smoke test en vivo (`register` → `login` → `POST/GET /projects` → `GET /audit-logs`) verificados.

## Auditoría de seguridad con `devsecops-repo-scanner`

Escaneo real ejecutado sobre el monorepo con [devsecops-repo-scanner](https://github.com/Fabri-art/devsecops-repo-scanner) (excluyendo únicamente carpetas locales ignoradas por Git: `.venv/`, `node_modules/` y `dist/`):

```powershell
docker run --rm -v "${PWD}:/scan:ro" --tmpfs /scan/backend/.venv:ro --tmpfs /scan/frontend/node_modules:ro --tmpfs /scan/frontend/dist:ro devsecops-repo-scanner /scan --tools bandit,semgrep,trivy
```

| Severidad | Hallazgos |
| --- | ---: |
| `CRITICAL` | 0 |
| `HIGH` | 0 |
| `MEDIUM` | 0 |
| `LOW` | 112 |
| `INFO` | 0 |
| **Total** | **112** |

| Herramienta | Estado | Detalle |
| --- | --- | --- |
| `bandit` | `ok` | `0` hallazgos en `backend/app/` y `backend/alembic/`. Los `110` avisos `LOW` pertenecen únicamente a `backend/tests/` (`99`× `B101` por `assert` de `pytest`, `9`× `B105` y `2`× `B106` por contraseñas/secretos sintéticos de prueba). |
| `semgrep` | `ok` | `0` hallazgos (`--config p/default`, `--metrics=off`). |
| `trivy` | `ok` | `0` vulnerabilidades en `backend/uv.lock` y `frontend/package-lock.json`. Solo `2` avisos `LOW` (`DS-0026`: ausencia de `HEALTHCHECK` dentro de `backend/Dockerfile` y `frontend/Dockerfile`, ya que los healthchecks se gestionan en `docker-compose.yml`; ambos contenedores corren con usuario no-root y pasaron `DS-002`). |

- **Código de salida:** `0` (todos los motores en `ok` y sin hallazgos `MEDIUM`, `HIGH` ni `CRITICAL`).
