from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
from pwdlib import PasswordHash

from app.config import Settings
from app.models import Role

_password_hasher = PasswordHash.recommended()


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return _password_hasher.verify(plain_password, password_hash)


@dataclass(frozen=True)
class TokenPayload:
    user_id: UUID
    org_id: UUID
    role: Role
    jti: str


def create_access_token(
    *,
    user_id: UUID,
    org_id: UUID,
    role: Role,
    settings: Settings,
) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "org_id": str(org_id),
        "role": role.value,
        "iss": settings.jwt_issuer,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
        "jti": str(uuid4()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str, settings: Settings) -> TokenPayload:
    decoded = jwt.decode(
        token,
        settings.jwt_secret,
        algorithms=[settings.jwt_algorithm],
        issuer=settings.jwt_issuer,
        options={"require": ["sub", "org_id", "role", "exp", "iat", "iss", "jti"]},
    )
    try:
        return TokenPayload(
            user_id=UUID(str(decoded["sub"])),
            org_id=UUID(str(decoded["org_id"])),
            role=Role(str(decoded["role"])),
            jti=str(decoded["jti"]),
        )
    except (KeyError, ValueError) as exc:
        raise jwt.InvalidTokenError("Malformed token claims.") from exc
