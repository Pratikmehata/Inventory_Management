from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_serializer,
    field_validator,
)

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Category = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
Quantity = Annotated[int, Field(ge=0, le=1_000_000_000)]
Price = Annotated[Decimal, Field(ge=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)]


class ProductCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    category: Category = "General"
    quantity: Quantity = 0
    price: Price = Decimal("0")


class ProductUpdate(BaseModel):
    """Partial update: only supplied fields change; explicit nulls are rejected."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    category: Category | None = None
    quantity: Quantity | None = None
    price: Price | None = None

    @field_validator("name", "category", "quantity", "price", mode="before")
    @classmethod
    def _no_explicit_null(cls, v):
        if v is None:
            raise ValueError("must not be null; omit the field to leave it unchanged")
        return v


def _as_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


class ProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: str
    quantity: int
    price: Decimal
    created_at: datetime
    updated_at: datetime

    @field_serializer("price")
    def _price_as_number(self, v: Decimal) -> float:
        return float(v)

    @field_serializer("created_at", "updated_at")
    def _ts(self, v: datetime) -> str:
        return _as_utc(v)


class StatsResponse(BaseModel):
    total_products: int
    total_quantity: int
    total_inventory_value: float
    database_type: str


class HealthResponse(BaseModel):
    status: str
    database: str
    version: str
    timestamp: str


class MessageResponse(BaseModel):
    message: str
