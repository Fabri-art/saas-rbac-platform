import os
from collections.abc import Generator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import Settings, get_settings
from app.database import Base, get_db
from app.dependencies import auth_rate_limiter


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        database_url=os.environ.get("TEST_DATABASE_URL", "sqlite+pysqlite:///:memory:"),
        jwt_secret="test-only-jwt-secret-minimum-32-characters-long",
        jwt_algorithm="HS256",
        jwt_issuer="saas-rbac-platform-test",
        jwt_expire_minutes=15,
        cookie_name="access_token",
        cookie_secure=False,
        cookie_samesite="lax",
        frontend_origin="http://localhost:5173",
        auth_rate_limit_max_attempts=50,
        auth_rate_limit_window_seconds=900,
    )


@pytest.fixture()
def db_session(test_settings: Settings) -> Generator[Session, None, None]:
    url = test_settings.database_url
    if url.startswith("sqlite"):
        engine = create_engine(
            url,
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )

        @event.listens_for(engine, "connect")
        def _enable_sqlite_fks(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    else:
        engine = create_engine(url, pool_pre_ping=True)

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    testing_session_local = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    session = testing_session_local()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(
    db_session: Session,
    test_settings: Settings,
) -> Generator[TestClient, None, None]:
    os.environ.setdefault("JWT_SECRET", test_settings.jwt_secret)
    from app.main import create_app

    auth_rate_limiter.reset()
    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_settings] = lambda: test_settings

    with TestClient(app) as test_client:
        yield test_client

    auth_rate_limiter.reset()


def register_tenant(
    client: TestClient,
    *,
    email: str,
    password: str = "StrongPass123!",
    full_name: str = "Admin User",
    org_name: str = "Acme Corp",
    org_slug: str = "acme-corp",
) -> dict[str, Any]:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "full_name": full_name,
            "organization_name": org_name,
            "organization_slug": org_slug,
        },
    )
    assert response.status_code == 201, response.text
    client.cookies.clear()
    return response.json()


def bearer_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
