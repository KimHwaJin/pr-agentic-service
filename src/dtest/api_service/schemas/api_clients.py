"""Keys of the services and agents that call this API."""

from datetime import datetime
from typing import Literal

from pydantic import Field

from src.dtest.api_service.schemas.base import Model

ApiClientKind = Literal["standard", "master"]


class ApiClientCreate(Model):
    name: str = Field(min_length=1, max_length=64)
    # executor/pr-batch tenant of the client (their TENANT_ID_PATTERN)
    tenant: str = Field(pattern=r"^[a-z][a-z0-9-]{1,62}[a-z0-9]$")
    # required to issue a key of this service's own tenant
    own_tenant: bool = False
    # the person the key is issued to: every request with it is theirs.
    # Our tenant: one of our active users (users.id or employee id);
    # another tenant: an SSO employee id (or a svc- system account)
    user_id: str = Field(min_length=1, max_length=64)
    # standard (일반키): gateway reads see only the owner's own; master
    # (마스터키): gateway reads see the whole tenant, user_id narrows
    # them, and it may cancel another user's execution
    kind: ApiClientKind = "standard"
    description: str | None = Field(None, max_length=2000)


class ApiClientRead(Model):
    id: str
    name: str
    tenant: str
    kind: ApiClientKind = "standard"
    # None: issued before keys had owners; refused until issued again
    owner_user_id: str | None = None
    key_prefix: str
    status: str
    description: str | None
    created_by: str
    created_at: datetime
    revoked_at: datetime | None
    last_used_at: datetime | None
    # its tenant was cut off; pr-batch not yet told (retried)
    batches_disable_pending: bool = False


class ApiClientIssued(Model):
    client: ApiClientRead
    # shown once: only its SHA-256 is kept
    api_key: str


class TenantRevoked(Model):
    tenant: str
    revoked: int
    # pr-batch turned the tenant's batches off (False for our own tenant,
    # or while a call failed: then batches_disable_pending, retried)
    batches_disabled: bool = False
    batches_disable_pending: bool = False
