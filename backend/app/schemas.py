from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import ProjectStatus, Role


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    created_at: datetime


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    full_name: str
    is_active: bool
    created_at: datetime


class OrgMembershipSummary(BaseModel):
    org_id: UUID
    org_name: str
    org_slug: str
    role: Role


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    organization_name: str = Field(min_length=2, max_length=120)
    organization_slug: str = Field(
        min_length=2,
        max_length=64,
        pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
    )


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    org_id: UUID | None = None


class SwitchOrgRequest(BaseModel):
    org_id: UUID


BEARER_SCHEME: Literal["bearer"] = "bearer"


class AuthSessionOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = BEARER_SCHEME
    expires_in: int
    user: UserOut
    active_org: OrganizationOut
    role: Role


class MeOut(BaseModel):
    user: UserOut
    active_org: OrganizationOut
    role: Role
    organizations: list[OrgMembershipSummary]


class MemberOut(BaseModel):
    user_id: UUID
    email: EmailStr
    full_name: str
    role: Role
    joined_at: datetime


class AddMemberRequest(BaseModel):
    email: EmailStr
    role: Role


class UpdateMemberRoleRequest(BaseModel):
    role: Role


class ProjectCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    status: ProjectStatus = ProjectStatus.ACTIVE


class ProjectUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    status: ProjectStatus | None = None


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    org_id: UUID
    name: str
    description: str | None
    status: ProjectStatus
    created_by: UUID | None
    created_at: datetime
    updated_at: datetime


class PaginationMeta(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


class PaginatedProjectsOut(BaseModel):
    data: list[ProjectOut]
    pagination: PaginationMeta


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    org_id: UUID
    actor_user_id: UUID | None
    action: str
    target_id: str | None
    created_at: datetime


class PaginatedAuditLogsOut(BaseModel):
    data: list[AuditLogOut]
    pagination: PaginationMeta
