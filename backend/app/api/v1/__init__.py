from fastapi import APIRouter

from app.api.v1 import (
    admin,
    admin_clients,
    admin_dashboard,
    admin_notifications,
    admin_payments,
    admin_reports,
    admin_reservations,
    admin_rooms,
    admin_settings,
    auth,
    branding,
    client,
    reservations,
    rooms,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(branding.router)
api_router.include_router(rooms.router)
api_router.include_router(reservations.router)
api_router.include_router(admin.router)
api_router.include_router(admin_dashboard.router)
api_router.include_router(admin_rooms.router)
api_router.include_router(admin_reservations.router)
api_router.include_router(admin_clients.router)
api_router.include_router(admin_settings.router)
api_router.include_router(admin_payments.router)
api_router.include_router(admin_reports.router)
api_router.include_router(admin_notifications.router)
api_router.include_router(client.router)
