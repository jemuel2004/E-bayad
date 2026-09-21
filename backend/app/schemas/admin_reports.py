from decimal import Decimal

from pydantic import BaseModel, Field


class ReservationReportCounts(BaseModel):
    pending: int
    approved: int
    rejected: int
    cancelled: int
    total: int


class PaymentReportSummary(BaseModel):
    month: int
    year: int
    total_expected: Decimal
    total_collected: Decimal
    outstanding_balance: Decimal
    overdue_accounts: int
    paid_clients: int
    unpaid_clients: int
    collection_rate: float = Field(description="0-100 percent of expected that was collected")


class OccupancyReportSummary(BaseModel):
    total_rooms: int
    available_rooms: int
    partially_occupied_rooms: int
    full_rooms: int
    reserved_rooms: int
    total_capacity: int
    current_occupants: int
    remaining_slots: int
    occupancy_rate: float


class AdminReportSummary(BaseModel):
    occupancy: OccupancyReportSummary
    payments: PaymentReportSummary
    reservations: ReservationReportCounts
    active_clients: int
