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
    chat,
    client,
    notifications,
    rent_payments,
    reservations,
    rooms,
    site_settings,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(branding.router)
api_router.include_router(site_settings.public_router)
api_router.include_router(rooms.router)
api_router.include_router(reservations.router)
api_router.include_router(admin.router)
api_router.include_router(admin_dashboard.router)
api_router.include_router(admin_rooms.router)
api_router.include_router(admin_reservations.router)
api_router.include_router(admin_clients.router)
api_router.include_router(admin_settings.router)
api_router.include_router(site_settings.admin_router)
# Registered before admin_payments so /admin/payments/submissions is never
# shadowed by a broader admin_payments route.
api_router.include_router(rent_payments.admin_router)
api_router.include_router(admin_payments.router)
api_router.include_router(admin_reports.router)
api_router.include_router(admin_notifications.router)
api_router.include_router(client.router)
api_router.include_router(rent_payments.client_router)
api_router.include_router(rent_payments.proof_router)
api_router.include_router(chat.router)
api_router.include_router(notifications.router)
