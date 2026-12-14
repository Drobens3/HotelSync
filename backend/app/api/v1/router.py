from fastapi import APIRouter

from app.api.v1 import agents, audit, auth, dashboard, notifications, properties, public, rooms, subscription

api_router = APIRouter()
for module in (auth, properties, dashboard, agents, rooms, notifications, audit, subscription, public):
    api_router.include_router(module.router)
