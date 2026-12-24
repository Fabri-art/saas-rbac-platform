from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.dependencies import (
    TenantContext,
    enforce_auth_rate_limit,
    get_tenant_context,
    record_audit,
)
from app.errors import APIError
from app.models import Membership, Organization, Role, User
from app.schemas import (
    AuthSessionOut,
    LoginRequest,
    MeOut,
    OrganizationOut,
    OrgMembershipSummary,
    RegisterRequest,
    SwitchOrgRequest,
    UserOut,
)
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

# Precomputed dummy hash to equalize timing when a login email does not exist.
_DUMMY_PASSWORD_HASH = hash_password("dummy-password-for-timing-mitigation")


def _set_auth_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.cookie_name,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.jwt_expire_minutes * 60,
        path="/",
    )


def _issue_session(
    response: Response,
    *,
    user: User,
    organization: Organization,
    role: Role,
    settings: Settings,
) -> AuthSessionOut:
    token = create_access_token(
        user_id=user.id,
        org_id=organization.id,
        role=role,
        settings=settings,
    )
    _set_auth_cookie(response, token, settings)
    return AuthSessionOut(
        access_token=token,
        expires_in=settings.jwt_expire_minutes * 60,
        user=UserOut.model_validate(user),
        active_org=OrganizationOut.model_validate(organization),
        role=role,
    )


@router.post(
    "/register",
    response_model=AuthSessionOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_auth_rate_limit)],
)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthSessionOut:
    email = payload.email.strip().lower()
    slug = payload.organization_slug.strip().lower()

    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise APIError(
            status_code=409,
            code="EMAIL_ALREADY_REGISTERED",
            message="An account with this email already exists.",
        )

    if db.scalar(select(Organization.id).where(Organization.slug == slug)) is not None:
        raise APIError(
            status_code=409,
            code="ORG_SLUG_TAKEN",
            message="This organization slug is already in use.",
        )

    organization = Organization(name=payload.organization_name.strip(), slug=slug)
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add_all([organization, user])
    db.flush()

    membership = Membership(user_id=user.id, org_id=organization.id, role=Role.ADMIN)
    db.add(membership)
    record_audit(
        db,
        org_id=organization.id,
        actor_user_id=user.id,
        action="org.registered",
        target_id=str(organization.id),
    )
    db.commit()
    db.refresh(organization)
    db.refresh(user)

    return _issue_session(
        response,
        user=user,
        organization=organization,
        role=membership.role,
        settings=settings,
    )


@router.post(
    "/login",
    response_model=AuthSessionOut,
    dependencies=[Depends(enforce_auth_rate_limit)],
)
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthSessionOut:
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))

    if user is None:
        verify_password(payload.password, _DUMMY_PASSWORD_HASH)
        raise APIError(
            status_code=401,
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )

    if not user.is_active or not verify_password(payload.password, user.password_hash):
        raise APIError(
            status_code=401,
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )

    stmt = (
        select(Membership, Organization)
        .join(Organization, Organization.id == Membership.org_id)
        .where(Membership.user_id == user.id)
        .order_by(Membership.created_at.asc())
    )
    if payload.org_id is not None:
        stmt = stmt.where(Membership.org_id == payload.org_id)

    row = db.execute(stmt).first()
    if row is None:
        raise APIError(
            status_code=404 if payload.org_id is not None else 403,
            code="ORG_MEMBERSHIP_NOT_FOUND",
            message="No active organization membership found for this account.",
        )

    membership, organization = row
    record_audit(
        db,
        org_id=organization.id,
        actor_user_id=user.id,
        action="auth.login",
        target_id=str(user.id),
    )
    db.commit()

    return _issue_session(
        response,
        user=user,
        organization=organization,
        role=membership.role,
        settings=settings,
    )


@router.post("/logout")
def logout(
    response: Response,
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    record_audit(
        db,
        org_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        action="auth.logout",
        target_id=str(ctx.user_id),
    )
    db.commit()
    response.delete_cookie(
        key=settings.cookie_name,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    return {"status": "logged_out"}


@router.get("/me", response_model=MeOut)
def get_me(
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
) -> MeOut:
    rows = db.execute(
        select(Membership, Organization)
        .join(Organization, Organization.id == Membership.org_id)
        .where(Membership.user_id == ctx.user_id)
        .order_by(Membership.created_at.asc())
    ).all()

    organizations = [
        OrgMembershipSummary(
            org_id=org.id,
            org_name=org.name,
            org_slug=org.slug,
            role=membership.role,
        )
        for membership, org in rows
    ]

    return MeOut(
        user=UserOut.model_validate(ctx.user),
        active_org=OrganizationOut.model_validate(ctx.organization),
        role=ctx.role,
        organizations=organizations,
    )


@router.post("/switch-org", response_model=AuthSessionOut)
def switch_org(
    payload: SwitchOrgRequest,
    response: Response,
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthSessionOut:
    row = db.execute(
        select(Membership, Organization)
        .join(Organization, Organization.id == Membership.org_id)
        .where(
            Membership.user_id == ctx.user_id,
            Membership.org_id == payload.org_id,
        )
    ).first()

    if row is None:
        raise APIError(
            status_code=404,
            code="ORG_NOT_FOUND",
            message="Organization not found.",
        )

    membership, organization = row
    record_audit(
        db,
        org_id=organization.id,
        actor_user_id=ctx.user_id,
        action="auth.switch_org",
        target_id=str(organization.id),
    )
    db.commit()

    return _issue_session(
        response,
        user=ctx.user,
        organization=organization,
        role=membership.role,
        settings=settings,
    )
