import time
from collections import defaultdict, deque
from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.errors import APIError
from app.models import AuditLog, Membership, Organization, Role, User
from app.security import decode_access_token

_bearer_scheme = HTTPBearer(auto_error=False)


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._attempts: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, max_attempts: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        bucket = self._attempts[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= max_attempts:
            raise APIError(
                status_code=429,
                code="RATE_LIMITED",
                message="Too many authentication attempts. Please try again later.",
            )
        bucket.append(now)

    def reset(self) -> None:
        self._attempts.clear()


auth_rate_limiter = SlidingWindowRateLimiter()


def enforce_auth_rate_limit(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    client_ip = request.client.host if request.client else "unknown"
    key = f"{client_ip}:{request.url.path}"
    auth_rate_limiter.check(
        key,
        max_attempts=settings.auth_rate_limit_max_attempts,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )


@dataclass(frozen=True)
class TenantContext:
    user_id: UUID
    org_id: UUID
    role: Role
    user: User
    organization: Organization


def _extract_token(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None,
    settings: Settings,
) -> str:
    if credentials is not None and credentials.credentials:
        return credentials.credentials
    cookie_token = request.cookies.get(settings.cookie_name)
    if cookie_token:
        return cookie_token
    raise APIError(
        status_code=401,
        code="UNAUTHENTICATED",
        message="Authentication required.",
    )


def get_tenant_context(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TenantContext:
    token = _extract_token(request, credentials, settings)
    try:
        token_payload = decode_access_token(token, settings)
    except jwt.PyJWTError as exc:
        raise APIError(
            status_code=401,
            code="INVALID_TOKEN",
            message="Invalid or expired access token.",
        ) from exc

    row = db.execute(
        select(User, Organization, Membership)
        .join(Membership, Membership.user_id == User.id)
        .join(Organization, Organization.id == Membership.org_id)
        .where(
            User.id == token_payload.user_id,
            Organization.id == token_payload.org_id,
        )
    ).first()

    if row is None:
        raise APIError(
            status_code=401,
            code="INVALID_SESSION",
            message="Active organization membership not found.",
        )

    user, organization, membership = row
    if not user.is_active:
        raise APIError(
            status_code=401,
            code="INACTIVE_USER",
            message="User account is inactive.",
        )

    # Always authorize against the live DB role so role changes take effect immediately.
    return TenantContext(
        user_id=user.id,
        org_id=organization.id,
        role=membership.role,
        user=user,
        organization=organization,
    )


def require_roles(*allowed_roles: Role) -> Callable[..., TenantContext]:
    allowed = frozenset(allowed_roles)

    def _dependency(ctx: TenantContext = Depends(get_tenant_context)) -> TenantContext:
        if ctx.role not in allowed:
            raise APIError(
                status_code=403,
                code="FORBIDDEN",
                message="You do not have permission to perform this action.",
            )
        return ctx

    return _dependency


def record_audit(
    db: Session,
    *,
    org_id: UUID,
    actor_user_id: UUID | None,
    action: str,
    target_id: str | None = None,
) -> None:
    db.add(
        AuditLog(
            org_id=org_id,
            actor_user_id=actor_user_id,
            action=action,
            target_id=target_id,
        )
    )
