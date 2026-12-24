from uuid import uuid4

from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from tests.conftest import bearer_headers, register_tenant


def test_health_and_security_headers(client: TestClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "default-src 'none'" in response.headers["content-security-policy"]


def test_register_sets_httponly_cookie_and_never_exposes_password_hash(
    client: TestClient,
) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Alice@Example.com",
            "password": "StrongPassword123!",
            "full_name": "Alice Admin",
            "organization_name": "Alpha Org",
            "organization_slug": "alpha-org",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["role"] == "ADMIN"
    assert body["user"]["email"] == "alice@example.com"
    assert "password_hash" not in body["user"]
    assert body["active_org"]["slug"] == "alpha-org"

    set_cookie = response.headers.get("set-cookie", "").lower()
    assert "access_token=" in set_cookie
    assert "httponly" in set_cookie
    assert "samesite=lax" in set_cookie

    # Cookie auth works directly without Authorization header.
    me_response = client.get("/api/v1/auth/me")
    assert me_response.status_code == 200
    assert me_response.json()["user"]["email"] == "alice@example.com"
    assert me_response.json()["role"] == "ADMIN"


def test_register_rejects_duplicate_email_and_slug(client: TestClient) -> None:
    register_tenant(client, email="dup@example.com", org_slug="dup-org")

    dup_email = client.post(
        "/api/v1/auth/register",
        json={
            "email": "DUP@example.com",
            "password": "StrongPassword123!",
            "full_name": "Other User",
            "organization_name": "Second Org",
            "organization_slug": "second-org",
        },
    )
    assert dup_email.status_code == 409
    assert dup_email.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"

    dup_slug = client.post(
        "/api/v1/auth/register",
        json={
            "email": "unique@example.com",
            "password": "StrongPassword123!",
            "full_name": "Unique User",
            "organization_name": "Another Org",
            "organization_slug": "dup-org",
        },
    )
    assert dup_slug.status_code == 409
    assert dup_slug.json()["error"]["code"] == "ORG_SLUG_TAKEN"


def test_login_supports_bearer_and_rejects_bad_credentials(client: TestClient) -> None:
    register_tenant(client, email="login@example.com", password="CorrectPassword1!")

    bad_password = client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "WrongPassword!"},
    )
    assert bad_password.status_code == 401
    assert bad_password.json()["error"]["code"] == "INVALID_CREDENTIALS"

    unknown_email = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": "WrongPassword!"},
    )
    assert unknown_email.status_code == 401
    assert unknown_email.json()["error"]["code"] == "INVALID_CREDENTIALS"

    login_ok = client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "CorrectPassword1!"},
    )
    assert login_ok.status_code == 200
    token = login_ok.json()["access_token"]
    client.cookies.clear()

    me_bearer = client.get("/api/v1/auth/me", headers=bearer_headers(token))
    assert me_bearer.status_code == 200
    assert me_bearer.json()["user"]["email"] == "login@example.com"


def test_logout_clears_cookie_and_requires_authentication(client: TestClient) -> None:
    unauthenticated = client.post("/api/v1/auth/logout")
    assert unauthenticated.status_code == 401

    client.post(
        "/api/v1/auth/register",
        json={
            "email": "logout@example.com",
            "password": "StrongPassword123!",
            "full_name": "Logout User",
            "organization_name": "Logout Org",
            "organization_slug": "logout-org",
        },
    )
    logout_res = client.post("/api/v1/auth/logout")
    assert logout_res.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401


def test_switch_org_verifies_membership_and_returns_404_for_foreign_org(
    client: TestClient,
) -> None:
    org_a = register_tenant(client, email="multi@example.com", org_name="Org A", org_slug="org-a")
    org_b = register_tenant(client, email="owner-b@example.com", org_name="Org B", org_slug="org-b")

    # Org B admin adds multi@example.com as VIEWER.
    add_res = client.post(
        "/api/v1/org/members",
        headers=bearer_headers(org_b["access_token"]),
        json={"email": "multi@example.com", "role": "VIEWER"},
    )
    assert add_res.status_code == 201

    # multi@example.com switches from Org A (ADMIN) to Org B (VIEWER).
    switch_res = client.post(
        "/api/v1/auth/switch-org",
        headers=bearer_headers(org_a["access_token"]),
        json={"org_id": org_b["active_org"]["id"]},
    )
    assert switch_res.status_code == 200
    switched = switch_res.json()
    assert switched["active_org"]["id"] == org_b["active_org"]["id"]
    assert switched["role"] == "VIEWER"
    client.cookies.clear()

    # Switching to an unknown or non-member organization returns 404.
    forbidden_switch = client.post(
        "/api/v1/auth/switch-org",
        headers=bearer_headers(org_a["access_token"]),
        json={"org_id": str(uuid4())},
    )
    assert forbidden_switch.status_code == 404
    assert forbidden_switch.json()["error"]["code"] == "ORG_NOT_FOUND"


def test_auth_rate_limiter_blocks_excessive_login_attempts(
    client: TestClient,
    test_settings: Settings,
) -> None:
    strict_settings = test_settings.model_copy(update={"auth_rate_limit_max_attempts": 3})
    client.app.dependency_overrides[get_settings] = lambda: strict_settings

    for _ in range(3):
        res = client.post(
            "/api/v1/auth/login",
            json={"email": "ratelimit@example.com", "password": "wrong"},
        )
        assert res.status_code == 401

    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "ratelimit@example.com", "password": "wrong"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMITED"
