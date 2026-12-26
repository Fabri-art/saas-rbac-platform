from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import (
    TenantContext,
    enforce_auth_rate_limit,
    get_tenant_context,
    record_audit,
    require_roles,
)
from app.errors import APIError
from app.models import Membership, Organization, Role, User
from app.schemas import AddMemberRequest, MemberOut, OrganizationOut, UpdateMemberRoleRequest

router = APIRouter(prefix="/org", tags=["organization"])


def _lock_organization(db: Session, org_id: UUID) -> None:
    db.execute(
        select(Organization.id)
        .where(Organization.id == org_id)
        .with_for_update()
    ).scalar_one_or_none()


def _count_org_admins(db: Session, org_id: UUID) -> int:
    count = db.scalar(
        select(func.count())
        .select_from(Membership)
        .where(Membership.org_id == org_id, Membership.role == Role.ADMIN)
    )
    return int(count or 0)


@router.get("", response_model=OrganizationOut)
def get_organization(ctx: TenantContext = Depends(get_tenant_context)) -> OrganizationOut:
    return OrganizationOut.model_validate(ctx.organization)


@router.get("/members", response_model=list[MemberOut])
def list_members(
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
) -> list[MemberOut]:
    rows = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.org_id == ctx.org_id)
        .order_by(Membership.created_at.asc())
    ).all()

    return [
        MemberOut(
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=membership.role,
            joined_at=membership.created_at,
        )
        for membership, user in rows
    ]


@router.post(
    "/members",
    response_model=MemberOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_auth_rate_limit)],
)
def add_member(
    payload: AddMemberRequest,
    ctx: TenantContext = Depends(require_roles(Role.ADMIN)),
    db: Session = Depends(get_db),
) -> MemberOut:
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email, User.is_active.is_(True)))
    if user is None:
        raise APIError(
            status_code=404,
            code="USER_NOT_FOUND",
            message="User not found.",
        )

    existing = db.scalar(
        select(Membership.id).where(
            Membership.user_id == user.id,
            Membership.org_id == ctx.org_id,
        )
    )
    if existing is not None:
        raise APIError(
            status_code=409,
            code="ALREADY_MEMBER",
            message="User is already a member of this organization.",
        )

    membership = Membership(user_id=user.id, org_id=ctx.org_id, role=payload.role)
    db.add(membership)
    record_audit(
        db,
        org_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        action="member.added",
        target_id=str(user.id),
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise APIError(
            status_code=409,
            code="ALREADY_MEMBER",
            message="User is already a member of this organization.",
        ) from exc
    db.refresh(membership)

    return MemberOut(
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=membership.role,
        joined_at=membership.created_at,
    )


@router.patch("/members/{user_id}", response_model=MemberOut)
def update_member_role(
    user_id: UUID,
    payload: UpdateMemberRoleRequest,
    ctx: TenantContext = Depends(require_roles(Role.ADMIN)),
    db: Session = Depends(get_db),
) -> MemberOut:
    _lock_organization(db, ctx.org_id)
    row = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(
            Membership.user_id == user_id,
            Membership.org_id == ctx.org_id,
        )
    ).first()

    if row is None:
        raise APIError(
            status_code=404,
            code="MEMBER_NOT_FOUND",
            message="Member not found.",
        )

    membership, user = row
    if membership.role == Role.ADMIN and payload.role != Role.ADMIN:
        if _count_org_admins(db, ctx.org_id) <= 1:
            raise APIError(
                status_code=409,
                code="LAST_ADMIN_PROTECTED",
                message="Cannot downgrade the last ADMIN of an organization.",
            )

    membership.role = payload.role
    record_audit(
        db,
        org_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        action="member.role_updated",
        target_id=str(user.id),
    )
    db.commit()
    db.refresh(membership)

    return MemberOut(
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=membership.role,
        joined_at=membership.created_at,
    )


@router.delete("/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(
    user_id: UUID,
    ctx: TenantContext = Depends(require_roles(Role.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    _lock_organization(db, ctx.org_id)
    membership = db.scalar(
        select(Membership).where(
            Membership.user_id == user_id,
            Membership.org_id == ctx.org_id,
        )
    )
    if membership is None:
        raise APIError(
            status_code=404,
            code="MEMBER_NOT_FOUND",
            message="Member not found.",
        )

    if membership.role == Role.ADMIN and _count_org_admins(db, ctx.org_id) <= 1:
        raise APIError(
            status_code=409,
            code="LAST_ADMIN_PROTECTED",
            message="Cannot remove the last ADMIN of an organization.",
        )

    db.delete(membership)
    record_audit(
        db,
        org_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        action="member.removed",
        target_id=str(user_id),
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
