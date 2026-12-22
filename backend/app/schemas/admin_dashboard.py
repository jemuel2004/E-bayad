from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class DashboardAttentionItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    title: str
    subtitle: str | None = None
    href: str
    created_at: datetime | None = None


class AdminDashboardSummary(BaseModel):
    pending_reservations: int
    awaiting_proof_review: int
    rent_payments_to_verify: int = 0
    active_clients: int
    available_rooms: int
    occupancy_rate: float = Field(description="0-100 percentage of filled capacity")
    outstanding_balance: Decimal
    overdue_accounts: int
    collected_this_month: Decimal
    expected_this_month: Decimal
    unread_notifications: int
    attention_items: list[DashboardAttentionItem]
