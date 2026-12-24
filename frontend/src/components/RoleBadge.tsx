import type { Role } from '../types/api';

const ROLE_STYLES: Record<Role, string> = {
  ADMIN: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  MEMBER: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  VIEWER: 'border-neutral-600 bg-neutral-800 text-neutral-300',
};

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-medium tracking-wide ${ROLE_STYLES[role]}`}
    >
      {role}
    </span>
  );
}
