from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import User
from tests.conftest import bearer_headers, register_tenant


def _setup_org_with_all_roles(client: TestClient) -> dict[str, Any]:
    admin_session = register_tenant(
        client,
        email="admin@acme.com",
        full_name="Acme Admin",
        org_name="Acme Corp",
        org_slug="acme",
    )
    member_own = register_tenant(
        client,
        email="member@acme.com",
        full_name="Acme Member",
        org_name="Member Personal",
        org_slug="member-personal",
    )
    viewer_own = register_tenant(
        client,
        email="viewer@acme.com",
        full_name="Acme Viewer",
        org_name="Viewer Personal",
        org_slug="viewer-personal",
    )

    admin_headers = bearer_headers(admin_session["access_token"])
    acme_org_id = admin_session["active_org"]["id"]

    assert (
        client.post(
            "/api/v1/org/members",
            headers=admin_headers,
            json={"email": "member@acme.com", "role": "MEMBER"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/org/members",
            headers=admin_headers,
            json={"email": "viewer@acme.com", "role": "VIEWER"},
        ).status_code
        == 201
    )

    member_token = client.post(
        "/api/v1/auth/switch-org",
        headers=bearer_headers(member_own["access_token"]),
        json={"org_id": acme_org_id},
    ).json()["access_token"]
    viewer_token = client.post(
        "/api/v1/auth/switch-org",
        headers=bearer_headers(viewer_own["access_token"]),
        json={"org_id": acme_org_id},
    ).json()["access_token"]
    client.cookies.clear()

    return {
        "org_id": acme_org_id,
        "admin": {"user_id": admin_session["user"]["id"], "headers": admin_headers},
        "member": {"user_id": member_own["user"]["id"], "headers": bearer_headers(member_token)},
        "viewer": {"user_id": viewer_own["user"]["id"], "headers": bearer_headers(viewer_token)},
    }


def test_rbac_matrix_for_admin_member_and_viewer(client: TestClient) -> None:
    actors = _setup_org_with_all_roles(client)
    admin_h = actors["admin"]["headers"]
    member_h = actors["member"]["headers"]
    viewer_h = actors["viewer"]["headers"]

    # Unauthenticated access is rejected with 401.
    assert client.get("/api/v1/projects").status_code == 401
    assert client.get("/api/v1/audit-logs").status_code == 401

    # ADMIN creates a project.
    created_by_admin = client.post(
        "/api/v1/projects",
        headers=admin_h,
        json={"name": "Core Platform", "description": "Initial project"},
    )
    assert created_by_admin.status_code == 201
    project_id = created_by_admin.json()["id"]

    # MEMBER can read, create, and update projects, but cannot delete or manage members/audit logs.
    assert client.get("/api/v1/org", headers=member_h).status_code == 200
    assert client.get("/api/v1/org/members", headers=member_h).status_code == 200
    assert client.get("/api/v1/projects", headers=member_h).status_code == 200
    assert client.get(f"/api/v1/projects/{project_id}", headers=member_h).status_code == 200

    member_project = client.post(
        "/api/v1/projects",
        headers=member_h,
        json={"name": "Member Feature"},
    )
    assert member_project.status_code == 201
    member_project_id = member_project.json()["id"]

    patch_by_member = client.patch(
        f"/api/v1/projects/{member_project_id}",
        headers=member_h,
        json={"status": "ARCHIVED"},
    )
    assert patch_by_member.status_code == 200
    assert patch_by_member.json()["status"] == "ARCHIVED"

    assert (
        client.delete(
            f"/api/v1/projects/{member_project_id}",
            headers=member_h,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/org/members",
            headers=member_h,
            json={"email": "viewer@acme.com", "role": "ADMIN"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/org/members/{actors['viewer']['user_id']}",
            headers=member_h,
            json={"role": "MEMBER"},
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/v1/org/members/{actors['viewer']['user_id']}",
            headers=member_h,
        ).status_code
        == 403
    )
    assert client.get("/api/v1/audit-logs", headers=member_h).status_code == 403

    # VIEWER has read-only access to org, members, and projects; 403 on mutations and audit logs.
    assert client.get("/api/v1/org", headers=viewer_h).status_code == 200
    assert client.get("/api/v1/org/members", headers=viewer_h).status_code == 200
    assert client.get("/api/v1/projects", headers=viewer_h).status_code == 200
    assert client.get(f"/api/v1/projects/{project_id}", headers=viewer_h).status_code == 200

    assert (
        client.post(
            "/api/v1/projects",
            headers=viewer_h,
            json={"name": "Denied"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/projects/{project_id}",
            headers=viewer_h,
            json={"name": "Denied"},
        ).status_code
        == 403
    )
    assert client.delete(f"/api/v1/projects/{project_id}", headers=viewer_h).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=viewer_h).status_code == 403

    # ADMIN can delete projects and read audit logs.
    assert (
        client.delete(
            f"/api/v1/projects/{member_project_id}",
            headers=admin_h,
        ).status_code
        == 204
    )
    audit_res = client.get("/api/v1/audit-logs", headers=admin_h)
    assert audit_res.status_code == 200
    actions = {entry["action"] for entry in audit_res.json()["data"]}
    expected_actions = {
        "org.registered",
        "member.added",
        "project.created",
        "project.updated",
        "project.deleted",
    }
    assert expected_actions <= actions


def test_role_downgrade_takes_effect_immediately_on_existing_jwt(client: TestClient) -> None:
    actors = _setup_org_with_all_roles(client)
    admin_h = actors["admin"]["headers"]
    member_h = actors["member"]["headers"]

    # Member can create before downgrade.
    before = client.post("/api/v1/projects", headers=member_h, json={"name": "Before"})
    assert before.status_code == 201

    # Admin downgrades member to VIEWER.
    downgrade = client.patch(
        f"/api/v1/org/members/{actors['member']['user_id']}",
        headers=admin_h,
        json={"role": "VIEWER"},
    )
    assert downgrade.status_code == 200
    assert downgrade.json()["role"] == "VIEWER"

    # Existing JWT immediately loses write permission without waiting for token expiry.
    after = client.post("/api/v1/projects", headers=member_h, json={"name": "After"})
    assert after.status_code == 403
    assert after.json()["error"]["code"] == "FORBIDDEN"


def test_cross_tenant_access_returns_404_and_prevents_data_leakage(client: TestClient) -> None:
    org_a = register_tenant(client, email="admin@orga.com", org_name="Org A", org_slug="org-a")
    org_b = register_tenant(client, email="admin@orgb.com", org_name="Org B", org_slug="org-b")
    headers_a = bearer_headers(org_a["access_token"])
    headers_b = bearer_headers(org_b["access_token"])

    proj_a = client.post(
        "/api/v1/projects",
        headers=headers_a,
        json={"name": "Secret Project A", "description": "Confidential"},
    ).json()
    proj_b = client.post(
        "/api/v1/projects",
        headers=headers_b,
        json={"name": "Project B"},
    ).json()

    # Org B cannot read, modify, or delete Org A's project (404, not 403).
    get_cross = client.get(f"/api/v1/projects/{proj_a['id']}", headers=headers_b)
    assert get_cross.status_code == 404
    assert get_cross.json()["error"]["code"] == "RESOURCE_NOT_FOUND"

    patch_cross = client.patch(
        f"/api/v1/projects/{proj_a['id']}",
        headers=headers_b,
        json={"name": "Tampered"},
    )
    assert patch_cross.status_code == 404
    assert patch_cross.json()["error"]["code"] == "RESOURCE_NOT_FOUND"

    delete_cross = client.delete(f"/api/v1/projects/{proj_a['id']}", headers=headers_b)
    assert delete_cross.status_code == 404
    assert delete_cross.json()["error"]["code"] == "RESOURCE_NOT_FOUND"

    # Org B cannot modify or remove Org A's members.
    assert (
        client.patch(
            f"/api/v1/org/members/{org_a['user']['id']}",
            headers=headers_b,
            json={"role": "VIEWER"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/org/members/{org_a['user']['id']}",
            headers=headers_b,
        ).status_code
        == 404
    )

    # Lists and audit logs are strictly isolated per tenant.
    list_b = client.get("/api/v1/projects", headers=headers_b).json()
    assert [item["id"] for item in list_b["data"]] == [proj_b["id"]]

    audit_b = client.get("/api/v1/audit-logs", headers=headers_b).json()
    assert all(entry["org_id"] == org_b["active_org"]["id"] for entry in audit_b["data"])

    # Org A's project remains intact.
    still_intact = client.get(f"/api/v1/projects/{proj_a['id']}", headers=headers_a)
    assert still_intact.status_code == 200
    assert still_intact.json()["name"] == "Secret Project A"


def test_last_admin_protection_returns_409_until_another_admin_exists(client: TestClient) -> None:
    actors = _setup_org_with_all_roles(client)
    admin_h = actors["admin"]["headers"]
    admin_id = actors["admin"]["user_id"]
    member_id = actors["member"]["user_id"]

    downgrade_last = client.patch(
        f"/api/v1/org/members/{admin_id}",
        headers=admin_h,
        json={"role": "MEMBER"},
    )
    assert downgrade_last.status_code == 409
    assert downgrade_last.json()["error"]["code"] == "LAST_ADMIN_PROTECTED"

    remove_last = client.delete(f"/api/v1/org/members/{admin_id}", headers=admin_h)
    assert remove_last.status_code == 409
    assert remove_last.json()["error"]["code"] == "LAST_ADMIN_PROTECTED"

    # Promote member to ADMIN; now downgrading the original admin succeeds.
    promote = client.patch(
        f"/api/v1/org/members/{member_id}",
        headers=admin_h,
        json={"role": "ADMIN"},
    )
    assert promote.status_code == 200

    downgrade_ok = client.patch(
        f"/api/v1/org/members/{admin_id}",
        headers=admin_h,
        json={"role": "MEMBER"},
    )
    assert downgrade_ok.status_code == 200
    assert downgrade_ok.json()["role"] == "MEMBER"


def test_projects_pagination_metadata(client: TestClient) -> None:
    org = register_tenant(client, email="pager@example.com", org_slug="pager-org")
    headers = bearer_headers(org["access_token"])

    for idx in range(5):
        res = client.post("/api/v1/projects", headers=headers, json={"name": f"Project {idx}"})
        assert res.status_code == 201

    page_1 = client.get("/api/v1/projects?page=1&page_size=2", headers=headers)
    assert page_1.status_code == 200
    body_1 = page_1.json()
    assert len(body_1["data"]) == 2
    assert body_1["pagination"] == {
        "page": 1,
        "page_size": 2,
        "total_items": 5,
        "total_pages": 3,
    }

    page_3 = client.get("/api/v1/projects?page=3&page_size=2", headers=headers)
    assert page_3.status_code == 200
    assert len(page_3.json()["data"]) == 1


def test_add_member_rejects_inactive_user_and_enforces_rate_limit(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    admin = register_tenant(client, email="admin-rl@example.com", org_slug="rl-org")
    inactive = register_tenant(client, email="inactive@example.com", org_slug="inactive-org")
    admin_headers = bearer_headers(admin["access_token"])

    user = db_session.scalar(select(User).where(User.email == inactive["user"]["email"]))
    assert user is not None
    user.is_active = False
    db_session.commit()

    res_inactive = client.post(
        "/api/v1/org/members",
        headers=admin_headers,
        json={"email": "inactive@example.com", "role": "VIEWER"},
    )
    assert res_inactive.status_code == 404
    assert res_inactive.json()["error"]["code"] == "USER_NOT_FOUND"

    # Exhaust remaining rate limit budget (test_settings.auth_rate_limit_max_attempts == 50).
    for idx in range(test_settings.auth_rate_limit_max_attempts - 1):
        res = client.post(
            "/api/v1/org/members",
            headers=admin_headers,
            json={"email": f"missing-{idx}@example.com", "role": "VIEWER"},
        )
        assert res.status_code == 404

    blocked = client.post(
        "/api/v1/org/members",
        headers=admin_headers,
        json={"email": "missing-final@example.com", "role": "VIEWER"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMITED"
