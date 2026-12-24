from math import ceil
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import TenantContext, get_tenant_context, record_audit, require_roles
from app.errors import APIError
from app.models import Project, Role
from app.schemas import (
    PaginatedProjectsOut,
    PaginationMeta,
    ProjectCreateRequest,
    ProjectOut,
    ProjectUpdateRequest,
)

router = APIRouter(prefix="/projects", tags=["projects"])


def _get_scoped_project(db: Session, *, project_id: UUID, org_id: UUID) -> Project:
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.org_id == org_id)
    )
    if project is None:
        raise APIError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Project not found.",
        )
    return project


@router.get("", response_model=PaginatedProjectsOut)
def list_projects(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
) -> PaginatedProjectsOut:
    total_items = int(
        db.scalar(
            select(func.count()).select_from(Project).where(Project.org_id == ctx.org_id)
        )
        or 0
    )
    total_pages = ceil(total_items / page_size) if total_items > 0 else 0
    offset = (page - 1) * page_size

    projects = db.scalars(
        select(Project)
        .where(Project.org_id == ctx.org_id)
        .order_by(Project.created_at.desc(), Project.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    return PaginatedProjectsOut(
        data=[ProjectOut.model_validate(project) for project in projects],
        pagination=PaginationMeta(
            page=page,
            page_size=page_size,
            total_items=total_items,
            total_pages=total_pages,
        ),
    )


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: UUID,
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    project = _get_scoped_project(db, project_id=project_id, org_id=ctx.org_id)
    return ProjectOut.model_validate(project)


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    ctx: TenantContext = Depends(require_roles(Role.ADMIN, Role.MEMBER)),
    db: Session = Depends(get_db),
) -> ProjectOut:
    project = Project(
        org_id=ctx.org_id,
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description is not None else None,
        status=payload.status,
        created_by=ctx.user_id,
    )
    db.add(project)
    db.flush()
    record_audit(
        db,
        org_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        action="project.created",
        target_id=str(project.id),
    )
    db.commit()
    db.refresh(project)
    return ProjectOut.model_validate(project)


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: UUID,
    payload: ProjectUpdateRequest,
    ctx: TenantContext = Depends(require_roles(Role.ADMIN, Role.MEMBER)),
    db: Session = Depends(get_db),
) -> ProjectOut:
    project = _get_scoped_project(db, project_id=project_id, org_id=ctx.org_id)

    if "name" in payload.model_fields_set and payload.name is not None:
        project.name = payload.name.strip()
    if "description" in payload.model_fields_set:
        project.description = (
            payload.description.strip() if payload.description is not None else None
        )
    if "status" in payload.model_fields_set and payload.status is not None:
        project.status = payload.status

    record_audit(
        db,
        org_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        action="project.updated",
        target_id=str(project.id),
    )
    db.commit()
    db.refresh(project)
    return ProjectOut.model_validate(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: UUID,
    ctx: TenantContext = Depends(require_roles(Role.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    project = _get_scoped_project(db, project_id=project_id, org_id=ctx.org_id)
    db.delete(project)
    record_audit(
        db,
        org_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        action="project.deleted",
        target_id=str(project_id),
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
