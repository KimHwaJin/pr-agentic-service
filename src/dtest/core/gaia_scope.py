"""Which project holds a user's gaia conversations.

gaia tells us who is talking only by an employee id in the request, which
we cannot check. So what comes in that way is kept apart: every user has
one project for it, no memory and no project instructions are read there,
and nothing of the user's other projects is in reach. The project is known
by its id, made from the user's id, so no column marks it.
"""

import uuid

from src.dtest.core.models import Project

_NAMESPACE = uuid.UUID("6f1d2c1a-7b55-4a51-9d0e-2f0c7f5f9a10")
NAME = "가이아"


def gaia_project_id(user_id: str) -> str:
    return str(uuid.uuid5(_NAMESPACE, user_id))


def is_gaia_project(project: Project) -> bool:
    return project.id == gaia_project_id(project.created_by)
