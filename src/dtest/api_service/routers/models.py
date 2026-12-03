from fastapi import APIRouter

from src.dtest.api_service.deps import ServicesDep, UserOrServiceDep
from src.dtest.api_service.schemas.users import ModelList

router = APIRouter(tags=["models"])


@router.get("/models", response_model=ModelList)
async def list_models(services: ServicesDep, _user: UserOrServiceDep):
    """Chat models users can pick: exactly the ``models`` of the config.

    The list is no one's: a key of another tenant may read it too.
    """
    return ModelList(items=services.settings.models)
