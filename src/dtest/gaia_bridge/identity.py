"""gaia caller -> our user and chat session.

gaia sends an employee id (the one SSO gives) and its own session id, and
we cannot check either. So a gaia conversation is sealed:

- only a user who has logged in to this service is answered (no user is
  made from an id in a request);
- its sessions are in the user's gaia project (core.gaia_scope), where no
  memory and no project instructions are read, apart from every project
  the user works in on our own screens;
- a session is continued only by a call that sends the same gaia session
  id. A call without one gets a session of its own, never found again, so
  the employee id alone reaches nothing said before.
"""

from sqlalchemy import select

from src.dtest.core.gaia_scope import NAME, gaia_project_id
from src.dtest.core.models import ChatSession, Project, ProjectMember, User
from src.dtest.core.services import Services
from src.dtest.gaia_bridge.models import GaiaSession


async def user_for(services: Services, employee_id: str) -> User | None:
    """Our user of a gaia employee id; None before their first SSO login.

    The same person whatever case gaia and SSO spell the id in: users.id
    is the lowercased employee id (api_service.users.user_id_of).
    """
    async with services.db.sessions() as db:
        return await db.scalar(
            select(User).where(User.employee_id == employee_id)
        ) or await db.get(User, employee_id.strip().lower())


def continues(user: User, gaia_session_id: str) -> bool:
    """Whether this gaia session id can name a conversation to go on with.

    Not when there is none, and not when it is only the employee id again:
    that is known to whoever knows the employee id.
    """
    given = gaia_session_id.strip().lower()
    return bool(given) and given not in {
        user.id.lower(),
        (user.employee_id or "").lower(),
    }


async def _project(db, user: User) -> str:
    """The user's gaia project, made on first use (and brought back when
    the user deleted it in our UI)."""
    project_id = gaia_project_id(user.id)
    project = await db.get(Project, project_id)
    if project is None:
        db.add(Project(id=project_id, name=NAME, created_by=user.id))
        await db.flush()
        db.add(
            ProjectMember(project_id=project_id, user_id=user.id, role="owner")
        )
    elif project.deleted_at is not None:
        project.deleted_at = None
    return project_id


async def session_for(
    services: Services, user: User, gaia_session_id: str, first_text: str
) -> str:
    """Our session id for this gaia session.

    Created on first use, and again when the user deleted it in our UI or
    when it is one made before gaia sessions had a project of their own.
    Without a gaia session id it is a new session every time.
    """
    linked = continues(user, gaia_session_id)
    async with services.db.sessions() as db:
        project_id = await _project(db, user)
        link = (
            await db.get(GaiaSession, (user.id, gaia_session_id))
            if linked
            else None
        )
        if link is not None:
            current = await db.get(ChatSession, link.session_id)
            if (
                current is not None
                and current.deleted_at is None
                and current.project_id == project_id
            ):
                await db.commit()
                return current.id
        session = ChatSession(
            project_id=project_id, user_id=user.id, title=first_text[:40]
        )
        db.add(session)
        await db.flush()
        if link is not None:
            link.session_id = session.id
        elif linked:
            db.add(
                GaiaSession(
                    user_id=user.id,
                    gaia_session_id=gaia_session_id,
                    session_id=session.id,
                )
            )
        await db.commit()
        return session.id
