from math import ceil

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import TenantContext, require_roles
from app.models import AuditLog, Role
from app.schemas import AuditLogOut, PaginatedAuditLogsOut, PaginationMeta

router = APIRouter(prefix="/audit-logs", tags=["audit"])


@router.get("", response_model=PaginatedAuditLogsOut)
def list_audit_logs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    ctx: TenantContext = Depends(require_roles(Role.ADMIN)),
    db: Session = Depends(get_db),
) -> PaginatedAuditLogsOut:
    total_items = int(
        db.scalar(
            select(func.count()).select_from(AuditLog).where(AuditLog.org_id == ctx.org_id)
        )
        or 0
    )
    total_pages = ceil(total_items / page_size) if total_items > 0 else 0
    offset = (page - 1) * page_size

    logs = db.scalars(
        select(AuditLog)
        .where(AuditLog.org_id == ctx.org_id)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    return PaginatedAuditLogsOut(
        data=[AuditLogOut.model_validate(entry) for entry in logs],
        pagination=PaginationMeta(
            page=page,
            page_size=page_size,
            total_items=total_items,
            total_pages=total_pages,
        ),
    )
