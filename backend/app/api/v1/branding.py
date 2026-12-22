from fastapi import APIRouter

from app.schemas.branding import BrandingOut
from app.services import branding_service

router = APIRouter(prefix="/branding", tags=["branding"])


@router.get("", response_model=BrandingOut)
def get_branding() -> BrandingOut:
    return BrandingOut(logo_url=branding_service.get_logo_url())
