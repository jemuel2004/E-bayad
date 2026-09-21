from pydantic import BaseModel


class BrandingOut(BaseModel):
    logo_url: str | None
    """Custom logo path under /uploads/branding, or null for the default SVG."""
